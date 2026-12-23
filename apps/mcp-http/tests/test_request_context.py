"""请求级模型凭证与用户隔离基础测试。"""

from __future__ import annotations

from types import SimpleNamespace

import httpx
import pytest
from starlette.requests import Request
from starlette.responses import JSONResponse

from metaontic_mcp.context import (
    MODEL_API_KEY_HEADER,
    CredentialState,
    ModelCredentialMiddleware,
    RequestStateCredentialProvider,
    build_request_identity,
    identity_from_context,
)

SECRET = "model-secret-key-0123456789"
OTHER_SECRET = "other-model-secret-key-9876543210"


def test_build_request_identity_is_per_request_and_redacted() -> None:
    missing = build_request_identity("req-missing", None)
    blank = build_request_identity("req-blank", "   ")
    invalid = build_request_identity("req-invalid", "bad key")
    first = build_request_identity("req-1", SECRET)
    second = build_request_identity("req-2", SECRET)
    other = build_request_identity("req-3", OTHER_SECRET)

    assert missing.credential_state is CredentialState.MISSING
    assert blank.credential_state is CredentialState.MISSING
    assert invalid.credential_state is CredentialState.INVALID
    assert invalid.model_api_key is None
    assert first.credential_state is CredentialState.PRESENT
    assert first.model_api_key == SECRET
    assert first.subject is not None
    assert first.subject.startswith("sha256:")
    assert first.subject == second.subject
    assert first.subject != other.subject
    assert SECRET not in repr(first)
    assert OTHER_SECRET not in repr(other)


async def test_middleware_injects_identity_into_request_state() -> None:
    async def inner(scope, receive, send):
        request = Request(scope)
        identity = request.state.metaontic_identity
        payload = {
            "request_id": identity.request_id,
            "credential_state": identity.credential_state.value,
            "subject": identity.subject,
            "has_key": identity.model_api_key is not None,
        }
        await JSONResponse(payload)(scope, receive, send)

    async def with_request_id(scope, receive, send):
        state = scope.setdefault("state", {})
        state["request_id"] = "req-middleware"
        await ModelCredentialMiddleware(inner)(scope, receive, send)

    transport = httpx.ASGITransport(app=with_request_id)
    async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
        present = await client.get("/mcp", headers={MODEL_API_KEY_HEADER: SECRET})
        assert present.json()["request_id"] == "req-middleware"
        assert present.json()["credential_state"] == "present"
        assert present.json()["has_key"] is True
        assert SECRET not in present.text

        missing = await client.get("/mcp")
        assert missing.json()["credential_state"] == "missing"
        assert missing.json()["subject"] is None

        invalid = await client.get("/mcp", headers={MODEL_API_KEY_HEADER: "bad key"})
        assert invalid.json()["credential_state"] == "invalid"
        assert "bad key" not in invalid.text

        duplicate = await client.get(
            "/mcp",
            headers=[
                (MODEL_API_KEY_HEADER, SECRET),
                (MODEL_API_KEY_HEADER, OTHER_SECRET),
            ],
        )
        assert duplicate.json()["credential_state"] == "invalid"
        assert SECRET not in duplicate.text
        assert OTHER_SECRET not in duplicate.text


def test_provider_and_context_never_read_client_declared_user_id() -> None:
    identity = build_request_identity("req-1", SECRET)
    scope = {
        "type": "http",
        "method": "POST",
        "path": "/mcp",
        "headers": [],
        "state": {"metaontic_identity": identity},
    }
    request = Request(scope)
    provider = RequestStateCredentialProvider()
    assert provider.resolve(request) is identity
    assert provider.resolve(None).credential_state is CredentialState.MISSING

    context = SimpleNamespace(request_context=SimpleNamespace(request=request))
    assert identity_from_context(context) is identity
    assert identity_from_context(None).credential_state is CredentialState.MISSING

    forged_context = SimpleNamespace(
        request_context=SimpleNamespace(
            request=Request(
                {
                    "type": "http",
                    "method": "POST",
                    "path": "/mcp",
                    "headers": [],
                    "state": {},
                }
            )
        )
    )
    assert identity_from_context(forged_context).credential_state is CredentialState.MISSING


async def test_middleware_does_not_log_model_key(
    caplog: pytest.LogCaptureFixture,
) -> None:
    async def inner(scope, receive, send):
        await JSONResponse({"ok": True})(scope, receive, send)

    transport = httpx.ASGITransport(app=ModelCredentialMiddleware(inner))
    async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
        response = await client.get("/mcp", headers={MODEL_API_KEY_HEADER: SECRET})
        assert response.status_code == 200
    assert SECRET not in caplog.text
