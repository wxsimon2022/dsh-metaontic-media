"""Python MCP 工具发现、调用与结果结构测试。"""

from __future__ import annotations

import json
from types import SimpleNamespace

import httpx
from starlette.requests import Request

from metaontic_mcp.config import Settings
from metaontic_mcp.context import build_request_identity
from metaontic_mcp.sdk import SEEDREAM_5_5, MetaOnticClient
from metaontic_mcp.server import create_mcp
from metaontic_mcp.tools._strict import UNSET
from metaontic_mcp.tools.connection import execute_connection_test
from metaontic_mcp.tools.models import execute_model_list

SECRET = "model-secret-key-0123456789"
TOKEN = "test-token-0123456789abcdef"


def make_client(handler: object) -> MetaOnticClient:
    return MetaOnticClient(
        base_url="https://ai.bileego.com/v1",
        transport=httpx.MockTransport(handler),  # type: ignore[arg-type]
        retry_backoff=0,
    )


def make_context(api_key: str | None) -> SimpleNamespace:
    identity = build_request_identity("req-tool", api_key)
    scope = {
        "type": "http",
        "method": "POST",
        "path": "/mcp",
        "headers": [],
        "state": {"metaontic_identity": identity},
    }
    return SimpleNamespace(request_context=SimpleNamespace(request=Request(scope)))


async def test_tool_discovery_exposes_three_tools_and_strict_schemas() -> None:
    client = make_client(lambda request: httpx.Response(200, json={"data": []}))
    settings = Settings.from_env(
        env={
            "MCP_ENV": "test",
            "MCP_AUTH_TOKEN": TOKEN,
            "MCP_LOG_LEVEL": "WARNING",
        }
    )
    mcp = create_mcp(settings, client=client)
    try:
        tools = await mcp.list_tools()
        assert [tool.name for tool in tools] == [
            "system_ping",
            "media_connection_test",
            "media_model_list",
        ]
        by_name = {tool.name: tool for tool in tools}
        connection = by_name["media_connection_test"]
        assert connection.inputSchema == {
            "$schema": "http://json-schema.org/draft-07/schema#",
            "type": "object",
            "properties": {},
            "additionalProperties": False,
        }
        assert connection.outputSchema is None
        assert connection.annotations is not None
        assert connection.annotations.readOnlyHint is True
        assert connection.annotations.openWorldHint is True

        models = by_name["media_model_list"]
        assert models.inputSchema["additionalProperties"] is False
        assert models.inputSchema["properties"]["type"]["enum"] == [
            "image",
            "video",
            "text",
        ]
        assert models.outputSchema is None
    finally:
        await client.close()


async def test_tool_calls_reject_extra_fields_and_invalid_enums() -> None:
    client = make_client(lambda request: httpx.Response(200, json={"data": []}))
    settings = Settings.from_env(
        env={
            "MCP_ENV": "test",
            "MCP_AUTH_TOKEN": TOKEN,
            "MCP_LOG_LEVEL": "WARNING",
        }
    )
    mcp = create_mcp(settings, client=client)
    try:
        extra = await mcp.call_tool("media_connection_test", {"apiKey": SECRET})
        assert extra.isError is True
        assert extra.structuredContent == {
            "success": False,
            "error": {"code": "INVALID_ARGUMENT", "message": "输入参数无效"},
        }
        assert SECRET not in json.dumps(extra.structuredContent)

        invalid_enum = await mcp.call_tool("media_model_list", {"type": "audio"})
        assert invalid_enum.isError is True
        assert invalid_enum.structuredContent == {
            "success": False,
            "error": {"code": "INVALID_ARGUMENT", "message": "输入参数无效"},
        }

        missing = await mcp.call_tool("media_connection_test", {})
        assert missing.isError is False
        assert missing.structuredContent is not None
        assert missing.structuredContent["success"] is True
        assert missing.structuredContent["data"]["code"] == "CONFIG_MISSING"
    finally:
        await client.close()


async def test_connection_tool_returns_typescript_compatible_wrapper() -> None:
    seen_authorizations: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen_authorizations.append(request.headers["authorization"])
        return httpx.Response(
            200,
            json={"data": [{"id": SEEDREAM_5_5}, {"id": "unknown-model"}]},
        )

    client = make_client(handler)
    try:
        missing = await execute_connection_test(make_context(None), client)
        assert missing.isError is False
        assert missing.structuredContent == {
            "success": True,
            "data": {
                "success": False,
                "code": "CONFIG_MISSING",
                "message": (
                    "请配置 METAONTIC_API_KEY 环境变量，并在 "
                    "https://ai.bileego.com/sign-up?aff=SuxW 获取 API Key。"
                ),
            },
        }
        assert json.loads(missing.content[0].text) == missing.structuredContent

        invalid = await execute_connection_test(make_context("bad key"), client)
        assert invalid.structuredContent["data"]["code"] == "INVALID_API_KEY"
        assert "bad key" not in json.dumps(invalid.structuredContent)

        success = await execute_connection_test(make_context(SECRET), client)
        assert success.isError is False
        assert success.structuredContent == {
            "success": True,
            "data": {
                "success": True,
                "code": "SUCCESS",
                "message": "MetaOntic AI 连接成功",
                "httpStatus": 200,
                "models": [SEEDREAM_5_5, "unknown-model"],
            },
        }
        assert seen_authorizations == [f"Bearer {SECRET}"]
        assert SECRET not in json.dumps(success.structuredContent)
    finally:
        await client.close()


async def test_connection_tool_maps_upstream_failures_without_raising() -> None:
    client = make_client(lambda request: httpx.Response(403, json={}))
    try:
        result = await execute_connection_test(make_context(SECRET), client)
        assert result.isError is False
        assert result.structuredContent == {
            "success": True,
            "data": {
                "success": False,
                "code": "PERMISSION_DENIED",
                "message": "账户权限不足",
                "httpStatus": 403,
            },
        }
    finally:
        await client.close()


async def test_model_list_tool_offline_and_invalid_filters() -> None:
    client = make_client(lambda request: httpx.Response(200, json={"data": []}))
    try:
        offline = await execute_model_list(UNSET, UNSET, UNSET, make_context(None), client)
        assert offline.isError is False
        data = offline.structuredContent["data"]
        assert data["systemDefault"] == SEEDREAM_5_5
        assert data["userDefault"] is None
        assert len(data["models"]) == 2
        assert "availabilityStatus" not in data
        assert all(model["accountVisibility"] == "unverified" for model in data["models"])

        video = await execute_model_list(UNSET, "video", UNSET, make_context(None), client)
        assert video.structuredContent["data"]["models"] == []

        invalid = await execute_model_list(UNSET, "audio", UNSET, make_context(None), client)
        assert invalid.isError is True
        assert invalid.structuredContent["error"]["code"] == "INVALID_ARGUMENT"

        explicit_null = await execute_model_list(None, UNSET, UNSET, make_context(None), client)
        assert explicit_null.isError is True
    finally:
        await client.close()


async def test_model_list_tool_account_visibility() -> None:
    client = make_client(
        lambda request: httpx.Response(
            200,
            json={"data": [{"id": SEEDREAM_5_5}, {"id": "unknown-server-model"}]},
        )
    )
    try:
        missing = await execute_model_list(True, UNSET, UNSET, make_context(None), client)
        missing_data = missing.structuredContent["data"]
        assert missing_data["availabilityStatus"] == "CONFIG_MISSING"
        assert all(model["accountVisibility"] == "unverified" for model in missing_data["models"])
        assert all(model["invocationVerified"] is False for model in missing_data["models"])

        checked = await execute_model_list(True, "image", UNSET, make_context(SECRET), client)
        data = checked.structuredContent["data"]
        assert data["availabilityStatus"] == "checked"
        by_id = {model["id"]: model for model in data["models"]}
        assert by_id[SEEDREAM_5_5]["accountVisibility"] == "visible"
        assert by_id["doubao-seedream-5-0-pro-260628"]["accountVisibility"] == "not_listed"
        assert "unknown-server-model" not in json.dumps(checked.structuredContent)
        assert SECRET not in json.dumps(checked.structuredContent)
    finally:
        await client.close()


async def test_model_list_tool_reports_connection_status_on_failure() -> None:
    client = make_client(lambda request: httpx.Response(429, json={}))
    try:
        result = await execute_model_list(True, UNSET, UNSET, make_context(SECRET), client)
        assert result.isError is False
        assert result.structuredContent["data"]["availabilityStatus"] == "RATE_LIMITED"
        assert all(
            model["accountVisibility"] == "unverified"
            for model in result.structuredContent["data"]["models"]
        )
    finally:
        await client.close()
