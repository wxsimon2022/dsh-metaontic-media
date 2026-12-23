"""Python 与 TypeScript MCP 工具契约兼容性测试。"""

from __future__ import annotations

import json
from pathlib import Path

import httpx

from metaontic_mcp.config import Settings
from metaontic_mcp.sdk import CONNECTION_STATUSES, MetaOnticClient
from metaontic_mcp.server import create_mcp
from metaontic_mcp.tools._strict import UNSET
from metaontic_mcp.tools.connection import execute_connection_test
from metaontic_mcp.tools.models import execute_model_list

TOKEN = "test-token-0123456789abcdef"
BASELINE = json.loads(
    (Path(__file__).resolve().parents[3] / "docs/mcp/tool-contract.json").read_text(
        encoding="utf-8"
    )
)


async def test_python_tool_definitions_match_typescript_contract() -> None:
    client = MetaOnticClient(
        transport=httpx.MockTransport(lambda request: httpx.Response(200, json={"data": []})),
    )
    settings = Settings.from_env(
        env={
            "MCP_ENV": "test",
            "MCP_AUTH_TOKEN": TOKEN,
            "MCP_LOG_LEVEL": "WARNING",
        }
    )
    mcp = create_mcp(settings, client=client)
    try:
        tools = {tool.name: tool for tool in await mcp.list_tools()}
        baseline_tools = {tool["name"]: tool for tool in BASELINE["tools"]}
        for name in ("media_connection_test", "media_model_list"):
            assert tools[name].description == baseline_tools[name]["description"]
            assert tools[name].inputSchema == baseline_tools[name]["schema"]
            serialized = json.dumps(tools[name].inputSchema)
            for forbidden in ("apiKey", "api_key", "authorization", "baseUrl", "userId"):
                assert forbidden not in serialized
        assert list(CONNECTION_STATUSES) == BASELINE["connectionStatuses"]
    finally:
        await client.close()


async def test_python_tool_result_wrappers_match_typescript_required_results() -> None:
    client = MetaOnticClient(
        transport=httpx.MockTransport(lambda request: httpx.Response(200, json={"data": []})),
    )
    try:
        connection = await execute_connection_test(None, client)
        assert set(connection.structuredContent) == {"success", "data"}
        assert connection.structuredContent["success"] is True
        assert set(BASELINE["requiredResults"]["media_connection_test"].split()) <= set(
            connection.structuredContent["data"]
        )
        assert json.loads(connection.content[0].text) == connection.structuredContent

        models = await execute_model_list(UNSET, UNSET, UNSET, None, client)
        assert set(models.structuredContent) == {"success", "data"}
        assert set(BASELINE["requiredResults"]["media_model_list"].split()) <= set(
            models.structuredContent["data"]
        )
        assert json.loads(models.content[0].text) == models.structuredContent
    finally:
        await client.close()
