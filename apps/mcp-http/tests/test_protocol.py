"""真实 HTTP 协议与官方 MCP 客户端测试。"""

from __future__ import annotations

import json
from datetime import UTC, datetime

import httpx
import pytest
from conftest import RunningServer
from mcp import ClientSession
from mcp.client.streamable_http import streamable_http_client

from metaontic_mcp import get_version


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
                assert [tool.name for tool in listed.tools] == ["system_ping"]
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
