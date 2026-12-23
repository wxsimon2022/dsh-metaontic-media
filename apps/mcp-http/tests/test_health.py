"""健康检查、请求上下文与异常处理测试。"""

from __future__ import annotations

from datetime import UTC, datetime

import httpx

from metaontic_mcp import get_version
from metaontic_mcp.config import Settings
from metaontic_mcp.server import RequestContextMiddleware, ServiceState, create_app

TOKEN = "test-token-0123456789abcdef"


async def test_health_and_ready_endpoints_are_public(settings: Settings) -> None:
    app = create_app(settings)
    transport = httpx.ASGITransport(app=app)

    async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
        health = await client.get("/healthz")
        assert health.status_code == 200
        assert health.json() == {"status": "ok"}
        assert health.headers["x-request-id"]
        assert health.headers["x-content-type-options"] == "nosniff"
        assert health.headers["cache-control"] == "no-store"

        ready = await client.get("/readyz")
        assert ready.status_code == 200
        payload = ready.json()
        assert payload["status"] == "ready"
        assert payload["server_name"] == settings.server_name
        assert payload["version"] == get_version()
        assert payload["transport"] == "streamable-http"
        assert payload["path"] == "/mcp"
        assert payload["model_base_url"] == "https://ai.bileego.com/v1"
        assert payload["auth_mode"] == "bearer"
        assert payload["environment"] == "test"
        parsed = datetime.fromisoformat(payload["timestamp"].replace("Z", "+00:00"))
        assert parsed.tzinfo == UTC


async def test_ready_endpoint_reports_shutdown(settings: Settings) -> None:
    state = ServiceState(shutting_down=True)
    app = create_app(settings, state)
    transport = httpx.ASGITransport(app=app)

    async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
        response = await client.get("/readyz")
        assert response.status_code == 503
        assert response.json()["status"] == "not_ready"


async def test_request_id_is_preserved_and_invalid_value_is_replaced(settings: Settings) -> None:
    app = create_app(settings)
    transport = httpx.ASGITransport(app=app)

    async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
        preserved = await client.get("/healthz", headers={"X-Request-ID": "trace-123"})
        assert preserved.headers["x-request-id"] == "trace-123"

        replaced = await client.get("/healthz", headers={"X-Request-ID": "invalid id"})
        assert replaced.headers["x-request-id"] != "invalid id"
        assert len(replaced.headers["x-request-id"]) == 32


async def test_protected_mcp_route_requires_bearer(settings: Settings) -> None:
    app = create_app(settings)
    transport = httpx.ASGITransport(app=app)

    async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
        response = await client.get("/mcp")
        assert response.status_code == 401
        assert response.headers["www-authenticate"] == 'Bearer realm="metaontic-mcp-http"'


async def test_request_context_middleware_returns_500_json() -> None:
    async def failing_app(scope, receive, send):
        raise RuntimeError("boom")

    wrapped = RequestContextMiddleware(failing_app)
    transport = httpx.ASGITransport(app=wrapped, raise_app_exceptions=False)

    async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
        response = await client.get("/explode", headers={"X-Request-ID": "trace-500"})
        assert response.status_code == 500
        assert response.headers["x-request-id"] == "trace-500"
        assert response.headers["x-content-type-options"] == "nosniff"
        assert response.json() == {
            "error": "internal_error",
            "message": "Internal server error",
            "request_id": "trace-500",
        }
