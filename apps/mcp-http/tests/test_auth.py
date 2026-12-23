"""Bearer Token 解析、比较与中间件测试。"""

from __future__ import annotations

import logging

import httpx
import pytest
from starlette.responses import JSONResponse

from metaontic_mcp.auth.bearer import (
    BearerAuthMiddleware,
    BearerTokenVerifier,
    extract_bearer_token,
)

TOKEN = "test-token-0123456789abcdef"


@pytest.mark.parametrize(
    ("header", "expected"),
    [
        ("Bearer abc", "abc"),
        ("bearer abc", "abc"),
        ("Bearer abc-123", "abc-123"),
        ("Bearer  abc", "abc"),
        ("Bearer abc def", None),
        ("Bearer", None),
        ("Bearer ", None),
        ("Basic abc", None),
        ("abc", None),
        (None, None),
    ],
)
def test_extract_bearer_token(header: str | None, expected: str | None) -> None:
    assert extract_bearer_token(header) == expected


def test_verifier_uses_constant_time_comparison() -> None:
    verifier = BearerTokenVerifier(TOKEN)

    assert verifier.verify(TOKEN) is True
    assert verifier.verify("wrong-token") is False
    assert verifier.verify(None) is False
    assert TOKEN not in repr(verifier)


async def test_auth_middleware_rejects_missing_and_invalid_tokens() -> None:
    async def app(scope, receive, send):
        await JSONResponse({"ok": True})(scope, receive, send)

    wrapped = BearerAuthMiddleware(
        app,
        verifier=BearerTokenVerifier(TOKEN),
        exempt_paths={"/healthz"},
    )
    transport = httpx.ASGITransport(app=wrapped)
    async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
        missing = await client.get("/mcp")
        assert missing.status_code == 401
        assert missing.headers["www-authenticate"] == 'Bearer realm="metaontic-mcp-http"'
        assert missing.headers["cache-control"] == "no-store"
        assert missing.json() == {
            "error": "unauthorized",
            "message": "Missing or invalid bearer token",
        }

        invalid = await client.get("/mcp", headers={"Authorization": "Bearer wrong"})
        assert invalid.status_code == 401

        allowed = await client.get("/mcp", headers={"Authorization": f"Bearer {TOKEN}"})
        assert allowed.status_code == 200
        assert allowed.json() == {"ok": True}

        health = await client.get("/healthz")
        assert health.status_code == 200


async def test_auth_rejection_log_does_not_leak_token(
    caplog: pytest.LogCaptureFixture,
) -> None:
    secret = "wrong-token-that-must-not-be-logged"

    async def app(scope, receive, send):
        await JSONResponse({"ok": True})(scope, receive, send)

    wrapped = BearerAuthMiddleware(app, verifier=BearerTokenVerifier(TOKEN))
    transport = httpx.ASGITransport(app=wrapped)
    caplog.set_level(logging.WARNING, logger="metaontic_mcp.auth")
    async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
        response = await client.get("/mcp", headers={"Authorization": f"Bearer {secret}"})

    assert response.status_code == 401
    assert "auth rejected" in caplog.text
    assert secret not in caplog.text


async def test_model_api_key_header_does_not_replace_mcp_access_token() -> None:
    async def app(scope, receive, send):
        await JSONResponse({"ok": True})(scope, receive, send)

    wrapped = BearerAuthMiddleware(app, verifier=BearerTokenVerifier(TOKEN))
    transport = httpx.ASGITransport(app=wrapped)
    async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
        response = await client.get(
            "/mcp",
            headers={"X-MetaOntic-API-Key": "model-key-0123456789"},
        )
    assert response.status_code == 401
