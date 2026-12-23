"""Bearer Token 校验与 ASGI 鉴权中间件。"""

from __future__ import annotations

import hmac
import logging
from collections.abc import Iterable

from starlette.datastructures import Headers
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Receive, Scope, Send

logger = logging.getLogger("metaontic_mcp.auth")


def extract_bearer_token(header: str | None) -> str | None:
    """从 Authorization 头提取 Bearer Token，拒绝缺失、空值和 Token 内空白。"""
    if not header:
        return None
    scheme, separator, token = header.partition(" ")
    if not separator or scheme.lower() != "bearer":
        return None
    token = token.strip()
    if not token or any(character.isspace() for character in token):
        return None
    return token


class BearerTokenVerifier:
    """使用常量时间比较校验静态 Bearer Token。"""

    __slots__ = ("_expected",)

    def __init__(self, expected: str) -> None:
        if not expected:
            raise ValueError("Bearer token 不能为空")
        self._expected = expected

    def __repr__(self) -> str:
        return "BearerTokenVerifier(<redacted>)"

    def verify(self, token: str | None) -> bool:
        if token is None:
            return False
        return hmac.compare_digest(token.encode("utf-8"), self._expected.encode("utf-8"))


class BearerAuthMiddleware:
    """保护除健康检查外的所有 HTTP 路由。"""

    def __init__(
        self,
        app: ASGIApp,
        verifier: BearerTokenVerifier | None,
        exempt_paths: Iterable[str] = (),
    ) -> None:
        self.app = app
        self.verifier = verifier
        self.exempt_paths = frozenset(exempt_paths)

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or self.verifier is None:
            await self.app(scope, receive, send)
            return
        if scope.get("path") in self.exempt_paths:
            await self.app(scope, receive, send)
            return
        headers = Headers(scope=scope)
        token = extract_bearer_token(headers.get("authorization"))
        if token is None or not self.verifier.verify(token):
            state = scope.get("state")
            request_id = state.get("request_id", "-") if isinstance(state, dict) else "-"
            logger.warning(
                "auth rejected request_id=%s path=%s reason=%s",
                request_id,
                scope.get("path", "-"),
                "missing_or_malformed" if token is None else "invalid_token",
            )
            response = JSONResponse(
                {
                    "error": "unauthorized",
                    "message": "Missing or invalid bearer token",
                },
                status_code=401,
                headers={
                    "WWW-Authenticate": 'Bearer realm="metaontic-mcp-http"',
                    "Cache-Control": "no-store",
                },
            )
            await response(scope, receive, send)
            return
        await self.app(scope, receive, send)
