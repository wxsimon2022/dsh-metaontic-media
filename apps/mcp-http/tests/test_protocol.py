"""真实 HTTP 协议与官方 MCP 客户端测试。"""

from __future__ import annotations

import asyncio
import json
from datetime import UTC, datetime

import httpx
import pytest
from conftest import MockModelServer, RunningServer
from mcp import ClientSession
from mcp.client.streamable_http import streamable_http_client

from metaontic_mcp import get_version
from metaontic_mcp.sdk import SEEDREAM_5_5

MODEL_KEY_ONE = "model-key-one-0123456789"
MODEL_KEY_TWO = "model-key-two-9876543210"


async def test_official_mcp_client_initialize_list_and_ping(running_server: RunningServer) -> None:
    async with httpx.AsyncClient(
        headers={"Authorization": f"Bearer {running_server.token}"},
        trust_env=False,
        timeout=10,
    ) as http_client:
        async with streamable_http_client(
            running_server.mcp_url,
            http_client=http_client,
        ) as (read_stream, write_stream, _):
            async with ClientSession(read_stream, write_stream) as session:
                initialized = await session.initialize()
                assert initialized.serverInfo.name == "MetaOntic Media MCP HTTP"

                listed = await session.list_tools()
                assert [tool.name for tool in listed.tools] == [
                    "system_ping",
                    "media_connection_test",
                    "media_model_list",
                ]
                tool = listed.tools[0]
                assert tool.annotations is not None
                assert tool.annotations.readOnlyHint is True
                assert tool.annotations.destructiveHint is False
                assert tool.annotations.idempotentHint is True
                assert tool.annotations.openWorldHint is False
                assert tool.inputSchema["type"] == "object"
                assert tool.inputSchema.get("required", []) == []

                result = await session.call_tool("system_ping", {})
                assert result.isError is False
                if result.structuredContent is not None:
                    payload = result.structuredContent
                else:
                    payload = json.loads(result.content[0].text)
                assert payload["status"] == "ok"
                assert payload["server_name"] == "MetaOntic Media MCP HTTP"
                assert payload["version"] == get_version()
                assert payload["transport"] == "streamable-http"
                timestamp = datetime.fromisoformat(payload["timestamp"].replace("Z", "+00:00"))
                assert timestamp.tzinfo == UTC


async def test_mcp_endpoint_rejects_missing_and_wrong_bearer_token(
    running_server: RunningServer,
) -> None:
    initialize_request = {
        "jsonrpc": "2.0",
        "id": 1,
        "method": "initialize",
        "params": {
            "protocolVersion": "2025-06-18",
            "capabilities": {},
            "clientInfo": {"name": "pytest", "version": "1.0"},
        },
    }
    headers = {
        "Accept": "application/json, text/event-stream",
        "Content-Type": "application/json",
    }
    async with httpx.AsyncClient(trust_env=False, timeout=10) as client:
        missing = await client.post(
            running_server.mcp_url,
            json=initialize_request,
            headers=headers,
        )
        assert missing.status_code == 401
        assert missing.json()["error"] == "unauthorized"

        wrong = await client.post(
            running_server.mcp_url,
            json=initialize_request,
            headers={**headers, "Authorization": "Bearer wrong-token"},
        )
        assert wrong.status_code == 401
        assert wrong.json()["error"] == "unauthorized"

        model_key_only = await client.post(
            running_server.mcp_url,
            json=initialize_request,
            headers={**headers, "X-MetaOntic-API-Key": MODEL_KEY_ONE},
        )
        assert model_key_only.status_code == 401
        assert model_key_only.json()["error"] == "unauthorized"


async def test_official_mcp_client_rejects_wrong_bearer_token(
    running_server: RunningServer,
) -> None:
    def contains_status_error(error: BaseException) -> bool:
        if isinstance(error, httpx.HTTPStatusError):
            return True
        if isinstance(error, BaseExceptionGroup):
            return any(contains_status_error(inner) for inner in error.exceptions)
        return False

    async with httpx.AsyncClient(
        headers={"Authorization": "Bearer wrong-token"},
        trust_env=False,
        timeout=10,
    ) as http_client:
        with pytest.raises(BaseExceptionGroup) as caught:
            async with streamable_http_client(
                running_server.mcp_url,
                http_client=http_client,
            ) as (read_stream, write_stream, _):
                async with ClientSession(read_stream, write_stream) as session:
                    await session.initialize()
    assert contains_status_error(caught.value)


async def test_real_server_health_and_ready_are_public(running_server: RunningServer) -> None:
    async with httpx.AsyncClient(trust_env=False, timeout=10) as client:
        health = await client.get(running_server.base_url + "/healthz")
        assert health.status_code == 200
        assert health.json() == {"status": "ok"}

        ready = await client.get(running_server.base_url + "/readyz")
        assert ready.status_code == 200
        assert ready.json()["status"] == "ready"


async def test_official_mcp_client_calls_offline_model_tools(running_server: RunningServer) -> None:
    async with httpx.AsyncClient(
        headers={"Authorization": f"Bearer {running_server.token}"},
        trust_env=False,
        timeout=10,
    ) as http_client:
        async with streamable_http_client(
            running_server.mcp_url,
            http_client=http_client,
        ) as (read_stream, write_stream, _):
            async with ClientSession(read_stream, write_stream) as session:
                await session.initialize()

                connection = await session.call_tool("media_connection_test", {})
                assert connection.isError is False
                assert connection.structuredContent["success"] is True
                assert connection.structuredContent["data"]["code"] == "CONFIG_MISSING"
                assert json.loads(connection.content[0].text) == connection.structuredContent

                listed = await session.call_tool(
                    "media_model_list",
                    {"type": "image", "operation": "edit"},
                )
                assert listed.isError is False
                data = listed.structuredContent["data"]
                assert data["systemDefault"] == SEEDREAM_5_5
                assert data["userDefault"] is None
                assert len(data["models"]) == 2
                assert all(model["accountVisibility"] == "unverified" for model in data["models"])

                rejected = await session.call_tool(
                    "media_connection_test",
                    {"apiKey": MODEL_KEY_ONE},
                )
                assert rejected.isError is True
                assert rejected.structuredContent["error"]["code"] == "INVALID_ARGUMENT"
                assert MODEL_KEY_ONE not in json.dumps(rejected.structuredContent)


async def test_official_mcp_client_uses_mock_model_service(
    model_running_server: RunningServer,
    mock_model_server: MockModelServer,
) -> None:
    mock_model_server.clear_requests()
    mock_model_server.set_response(
        200,
        {"data": [{"id": SEEDREAM_5_5}, {"id": "unknown-server-model"}]},
    )
    async with httpx.AsyncClient(
        headers={
            "Authorization": f"Bearer {model_running_server.token}",
            "X-MetaOntic-API-Key": MODEL_KEY_ONE,
        },
        trust_env=False,
        timeout=10,
    ) as http_client:
        async with streamable_http_client(
            model_running_server.mcp_url,
            http_client=http_client,
        ) as (read_stream, write_stream, _):
            async with ClientSession(read_stream, write_stream) as session:
                await session.initialize()

                connection = await session.call_tool("media_connection_test", {})
                assert connection.isError is False
                connection_data = connection.structuredContent["data"]
                assert connection_data["success"] is True
                assert connection_data["code"] == "SUCCESS"
                assert connection_data["httpStatus"] == 200
                assert connection_data["models"] == [SEEDREAM_5_5, "unknown-server-model"]

                listed = await session.call_tool(
                    "media_model_list",
                    {"checkAvailability": True},
                )
                assert listed.isError is False
                data = listed.structuredContent["data"]
                assert data["availabilityStatus"] == "checked"
                by_id = {model["id"]: model for model in data["models"]}
                assert by_id[SEEDREAM_5_5]["accountVisibility"] == "visible"
                assert by_id["doubao-seedream-5-0-pro-260628"]["accountVisibility"] == "not_listed"
                assert all(model["invocationVerified"] is False for model in data["models"])
                assert "unknown-server-model" not in json.dumps(listed.structuredContent)

    requests = mock_model_server.requests()
    assert len(requests) == 2
    assert all(request["path"] == "/v1/models" for request in requests)
    assert all(request["authorization"] == f"Bearer {MODEL_KEY_ONE}" for request in requests)
    log_text = model_running_server.log_file.read_text(encoding="utf-8")
    assert MODEL_KEY_ONE not in log_text
    assert MODEL_KEY_ONE not in json.dumps(connection.structuredContent)
    assert MODEL_KEY_ONE not in json.dumps(listed.structuredContent)


async def test_concurrent_mcp_requests_keep_model_credentials_isolated(
    model_running_server: RunningServer,
    mock_model_server: MockModelServer,
) -> None:
    mock_model_server.clear_requests()

    def responder(authorization: str) -> tuple[int, dict[str, object]]:
        if authorization == f"Bearer {MODEL_KEY_ONE}":
            return 200, {"data": [{"id": SEEDREAM_5_5}]}
        if authorization == f"Bearer {MODEL_KEY_TWO}":
            return 200, {"data": [{"id": "doubao-seedream-5-0-pro-260628"}]}
        return 401, {}

    mock_model_server.set_responder(responder)
    mock_model_server.set_delay(0.05)

    async def call_with_key(api_key: str) -> dict[str, object]:
        async with httpx.AsyncClient(
            headers={
                "Authorization": f"Bearer {model_running_server.token}",
                "X-MetaOntic-API-Key": api_key,
            },
            trust_env=False,
            timeout=10,
        ) as http_client:
            async with streamable_http_client(
                model_running_server.mcp_url,
                http_client=http_client,
            ) as (read_stream, write_stream, _):
                async with ClientSession(read_stream, write_stream) as session:
                    await session.initialize()
                    result = await session.call_tool(
                        "media_model_list",
                        {"checkAvailability": True},
                    )
                    assert result.isError is False
                    return result.structuredContent["data"]

    try:
        first, second = await asyncio.gather(
            call_with_key(MODEL_KEY_ONE),
            call_with_key(MODEL_KEY_TWO),
        )
    finally:
        mock_model_server.set_response(200, {"data": []})

    first_by_id = {model["id"]: model for model in first["models"]}
    second_by_id = {model["id"]: model for model in second["models"]}
    assert first["availabilityStatus"] == "checked"
    assert second["availabilityStatus"] == "checked"
    assert first_by_id[SEEDREAM_5_5]["accountVisibility"] == "visible"
    assert first_by_id["doubao-seedream-5-0-pro-260628"]["accountVisibility"] == "not_listed"
    assert second_by_id["doubao-seedream-5-0-pro-260628"]["accountVisibility"] == "visible"
    assert second_by_id[SEEDREAM_5_5]["accountVisibility"] == "not_listed"

    requests = mock_model_server.requests()
    assert len(requests) == 2
    assert {request["authorization"] for request in requests} == {
        f"Bearer {MODEL_KEY_ONE}",
        f"Bearer {MODEL_KEY_TWO}",
    }
