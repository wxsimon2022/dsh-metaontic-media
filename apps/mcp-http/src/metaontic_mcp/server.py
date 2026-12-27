"""FastMCP Streamable HTTP 服务装配。"""

from __future__ import annotations

import asyncio
import logging
import re
import time
from dataclasses import dataclass
from logging.handlers import RotatingFileHandler
from pathlib import Path
from uuid import uuid4

from mcp.server.fastmcp import FastMCP
from mcp.server.transport_security import TransportSecuritySettings
from starlette.datastructures import Headers, MutableHeaders
from starlette.requests import Request
from starlette.responses import JSONResponse
from starlette.routing import Route
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from . import get_version
from .auth import BearerAuthMiddleware, BearerTokenVerifier
from .auth.market import MarketAuth
from .config import Settings
from .context import ModelCredentialMiddleware
from .images import ImageStore
from .sdk import MetaOnticClient
from .sdk.images import ImageAPI
from .tools import register_tools
from .tools.images import register_images
from .tools.system import utc_now

LOGGER_NAME = "metaontic_mcp"
PUBLIC_PATHS = frozenset({"/healthz", "/readyz"})
_REQUEST_ID_RE = re.compile(r"^[A-Za-z0-9._-]{1,64}$")
_LOOPBACK_HOSTS = frozenset({"127.0.0.1", "localhost", "::1", "[::1]"})
_LOG_FORMAT = "%(asctime)s %(levelname)s %(name)s %(message)s"
_MAX_LOG_BYTES = 10 * 1024 * 1024
_LOG_BACKUP_COUNT = 5


@dataclass(slots=True)
class ServiceState:
    shutting_down: bool = False


def configure_logging(settings: Settings) -> None:
    """配置根日志，确保 stderr 与可选轮转文件都使用统一格式。"""
    level = getattr(logging, settings.log_level)
    root = logging.getLogger()
    root.setLevel(level)
    for handler in list(root.handlers):
        if getattr(handler, "_metaontic_mcp_handler", False):
            root.removeHandler(handler)
            handler.close()
    formatter = logging.Formatter(_LOG_FORMAT)
    stream_handler = logging.StreamHandler()
    stream_handler.setFormatter(formatter)
    stream_handler._metaontic_mcp_handler = True
    root.addHandler(stream_handler)
    if settings.log_file is not None:
        settings.log_file.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
        file_handler = RotatingFileHandler(
            settings.log_file,
            maxBytes=_MAX_LOG_BYTES,
            backupCount=_LOG_BACKUP_COUNT,
            encoding="utf-8",
        )
        file_handler.setFormatter(formatter)
        file_handler._metaontic_mcp_handler = True
        root.addHandler(file_handler)


def transport_security_for(settings: Settings) -> TransportSecuritySettings | None:
    """本机默认启用 DNS rebinding 防护；远程部署通过显式白名单启用。"""
    if settings.allowed_hosts or settings.allowed_origins:
        return TransportSecuritySettings(
            enable_dns_rebinding_protection=True,
            allowed_hosts=list(settings.allowed_hosts),
            allowed_origins=list(settings.allowed_origins),
        )
    if settings.host in _LOOPBACK_HOSTS:
        return TransportSecuritySettings(
            enable_dns_rebinding_protection=True,
            allowed_hosts=[
                "127.0.0.1",
                "127.0.0.1:*",
                "localhost",
                "localhost:*",
                "[::1]",
                "[::1]:*",
            ],
            allowed_origins=[
                "http://127.0.0.1",
                "http://127.0.0.1:*",
                "http://localhost",
                "http://localhost:*",
                "http://[::1]",
                "http://[::1]:*",
            ],
        )
    return None


class RequestContextMiddleware:
    """为每个 HTTP 请求注入请求 ID、访问日志与统一异常响应。"""

    def __init__(self, app: ASGIApp, logger: logging.Logger | None = None) -> None:
        self.app = app
        self.logger = logger or logging.getLogger(LOGGER_NAME + ".http")

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        headers = Headers(scope=scope)
        request_id = _request_id(headers.get("x-request-id"))
        state = scope.get("state")
        if not isinstance(state, dict):
            state = {}
            scope["state"] = state
        state["request_id"] = request_id
        started = time.perf_counter()
        status_code = 500
        response_started = False

        async def send_with_context(message: Message) -> None:
            nonlocal status_code, response_started
            if message["type"] == "http.response.start":
                response_started = True
                status_code = int(message["status"])
                response_headers = MutableHeaders(scope=message)
                response_headers["X-Request-ID"] = request_id
                response_headers.setdefault("X-Content-Type-Options", "nosniff")
                response_headers.setdefault("Cache-Control", "no-store")
            await send(message)

        try:
            await self.app(scope, receive, send_with_context)
        except Exception:
            self.logger.exception(
                "unhandled request error request_id=%s method=%s path=%s",
                request_id,
                scope.get("method", "-"),
                scope.get("path", "-"),
            )
            if response_started:
                raise
            response = JSONResponse(
                {
                    "error": "internal_error",
                    "message": "Internal server error",
                    "request_id": request_id,
                },
                status_code=500,
                headers={
                    "X-Request-ID": request_id,
                    "X-Content-Type-Options": "nosniff",
                    "Cache-Control": "no-store",
                },
            )
            await response(scope, receive, send)
            status_code = 500
        finally:
            duration_ms = (time.perf_counter() - started) * 1000
            self.logger.info(
                "request method=%s path=%s status=%d duration_ms=%.1f request_id=%s",
                scope.get("method", "-"),
                scope.get("path", "-"),
                status_code,
                duration_ms,
                request_id,
            )


class ServiceLifecycleMiddleware:
    """在 ASGI 进程生命周期内维护就绪状态，避免把无状态会话结束当成服务关闭。"""

    def __init__(
        self,
        app: ASGIApp,
        state: ServiceState,
        settings: Settings,
        client: MetaOnticClient | None = None,
        logger: logging.Logger | None = None,
    ) -> None:
        self.app = app
        self.state = state
        self.settings = settings
        self.client = client
        self.logger = logger or logging.getLogger(LOGGER_NAME)

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "lifespan":
            await self.app(scope, receive, send)
            return

        self.state.shutting_down = False
        self.logger.info(
            "server started server_name=%s transport=streamable-http path=%s auth_mode=%s",
            self.settings.server_name,
            self.settings.path,
            self.settings.auth_mode,
        )

        async def receive_with_lifecycle() -> Message:
            message = await receive()
            if message["type"] == "lifespan.shutdown":
                self.state.shutting_down = True
            return message

        try:
            await self.app(scope, receive_with_lifecycle, send)
        finally:
            self.state.shutting_down = True
            if self.client is not None:
                await self.client.close()
            self.logger.info("server stopped")


def register_health_routes(mcp: FastMCP, settings: Settings, state: ServiceState) -> None:
    @mcp.custom_route("/healthz", methods=["GET"], name="healthz")
    async def healthz(_request: Request) -> JSONResponse:
        return JSONResponse({"status": "ok"})

    @mcp.custom_route("/readyz", methods=["GET"], name="readyz")
    async def readyz(_request: Request) -> JSONResponse:
        ready = not state.shutting_down
        payload = {
            "status": "ready" if ready else "not_ready",
            "server_name": settings.server_name,
            "version": get_version(),
            "transport": "streamable-http",
            "path": settings.path,
            "model_base_url": settings.model_base_url,
            "auth_mode": settings.auth_mode,
            "environment": settings.environment,
            "timestamp": utc_now(),
        }
        return JSONResponse(payload, status_code=200 if ready else 503)


def create_mcp(
    settings: Settings | None = None,
    state: ServiceState | None = None,
    client: MetaOnticClient | None = None,
    store: ImageStore | None = None,
) -> FastMCP:
    settings = settings or Settings.from_env()
    state = state or ServiceState()
    client = client or MetaOnticClient(base_url=settings.model_base_url)
    configure_logging(settings)

    mcp = FastMCP(
        name=settings.server_name,
        instructions="MetaOntic 云端助手。先授权再生成，成功后调用 media_deliver 获取临时链接。"
        if store
        else (
            "MetaOntic Media HTTP MCP 基础服务。提供 system_ping、"
            "media_connection_test 和 media_model_list；当前不生成图片、文章或视频，"
            "不代理现有 TypeScript MCP 工具。"
        ),
        host=settings.host,
        port=settings.port,
        streamable_http_path=settings.path,
        json_response=settings.json_response,
        stateless_http=settings.stateless_http,
        max_request_body_size=settings.max_request_body_size,
        log_level=settings.log_level,
        transport_security=transport_security_for(settings),
    )
    register_tools(mcp, settings, client)
    if store:
        register_images(mcp, store)
    register_health_routes(mcp, settings, state)
    return mcp


def create_app(
    settings: Settings | None = None,
    state: ServiceState | None = None,
    client: MetaOnticClient | None = None,
) -> ASGIApp:
    """创建完整 ASGI 应用：鉴权、请求上下文与 Streamable HTTP MCP。"""
    settings = settings or Settings.from_env()
    state = state or ServiceState()
    client = client or MetaOnticClient(base_url=settings.model_base_url)
    store = (
        ImageStore(Path("cloud-images"), ImageAPI(settings.model_base_url))
        if settings.auth_mode == "model-key"
        else None
    )
    mcp = create_mcp(settings, state, client, store)
    app: ASGIApp = ServiceLifecycleMiddleware(
        mcp.streamable_http_app(),
        state,
        settings,
        client=client,
    )
    verifier = (
        BearerTokenVerifier(settings.auth_token)
        if settings.auth_mode == "bearer" and settings.auth_token
        else None
    )
    app = ModelCredentialMiddleware(app)
    if settings.auth_mode == "model-key":
        app = MarketAuth(app, client, settings.path)
    else:
        app = BearerAuthMiddleware(app, verifier=verifier, exempt_paths=PUBLIC_PATHS)
    wrapped = RequestContextMiddleware(app)
    if not store:
        return wrapped
    files = Route("/files/{token}", store.serve, methods=["GET"])

    async def dispatch(scope, receive, send):
        if scope["type"] == "lifespan":
            cleanup = asyncio.create_task(store.maintenance())
            try:
                await wrapped(scope, receive, send)
            finally:
                cleanup.cancel()
                await store.shutdown()
                await asyncio.gather(cleanup, return_exceptions=True)
            return
        if scope["type"] == "http" and scope["path"].startswith("/files/"):
            await files(scope, receive, send)
            return
        await wrapped(scope, receive, send)

    return dispatch


def _request_id(value: str | None) -> str:
    if value and _REQUEST_ID_RE.fullmatch(value):
        return value
    return uuid4().hex
