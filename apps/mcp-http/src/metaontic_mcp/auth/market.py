"""市场单密钥入口。由模型服务校验 Bearer，拒绝第二条身份来源。"""

import asyncio

from starlette.datastructures import Headers
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Receive, Scope, Send

from ..context.identity import MODEL_API_KEY_HEADER, build_request_identity
from ..sdk import MetaOnticClient
from .bearer import extract_bearer_token


class MarketAuth:
    def __init__(self, app: ASGIApp, client: MetaOnticClient, path: str):
        self.app, self.client, self.path = app, client, path

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or scope["path"] in {"/healthz", "/readyz"}:
            await self.app(scope, receive, send)
            return
        if scope["path"] != self.path:
            await JSONResponse({"error": "not_found"}, 404)(scope, receive, send)
            return
        headers = Headers(scope=scope)
        values = headers.getlist("authorization")
        token = extract_bearer_token(values[0]) if len(values) == 1 else None
        key = build_request_identity("-", token).model_api_key
        status = 401
        if key and MODEL_API_KEY_HEADER not in headers:
            try:
                async with asyncio.timeout(10):
                    check = await self.client.test_connection(key)
            except TimeoutError:
                check = {"success": False, "httpStatus": 503}
            if check["success"]:
                clean = [(k, v) for k, v in scope["headers"] if k.lower() != b"authorization"]
                clean.append((MODEL_API_KEY_HEADER.encode(), key.encode()))
                await self.app({**scope, "headers": clean}, receive, send)
                return
            status = check.get("httpStatus", 503)
            if status not in (401, 403, 429):
                status = 503
        await JSONResponse(
            {"error": "unauthorized" if status in (401, 403) else "upstream_unavailable"},
            status,
            headers={"WWW-Authenticate": "Bearer"},
        )(scope, receive, send)
