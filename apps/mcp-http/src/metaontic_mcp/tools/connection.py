"""模型服务连接测试工具。"""

from __future__ import annotations

from typing import Any

from mcp.server.fastmcp import Context, FastMCP
from mcp.server.fastmcp.utilities.func_metadata import ArgModelBase
from mcp.types import CallToolResult, ToolAnnotations
from pydantic import ConfigDict

from ..context import CredentialState, identity_from_context
from ..sdk import CONFIG_MISSING_MESSAGE, MetaOnticClient
from ._strict import register_strict_tool, tool_success

CONNECTION_TEST_DESCRIPTION = (
    "检查 MetaOntic AI 服务连通性及 API Key 是否可访问模型列表接口（GET /models）。"
    "仅在用户主动要求测试连接、验证配置或排查服务异常时调用；不生成图片，"
    "也不代表账户具有所有模型的调用权限。无需输入参数。返回结构化 success、code、"
    "message、可选 httpStatus 和 models；凭证缺失返回 CONFIG_MISSING。"
)

CONNECTION_TEST_SCHEMA: dict[str, Any] = {
    "$schema": "http://json-schema.org/draft-07/schema#",
    "type": "object",
    "properties": {},
    "additionalProperties": False,
}


class ConnectionTestArgs(ArgModelBase):
    model_config = ConfigDict(extra="forbid")


async def execute_connection_test(
    context: Context | object | None,
    client: MetaOnticClient,
) -> CallToolResult:
    identity = identity_from_context(context)
    if identity.credential_state is CredentialState.INVALID:
        result: dict[str, Any] = {
            "success": False,
            "code": "INVALID_API_KEY",
            "message": "API Key 格式无效",
        }
    elif identity.credential_state is CredentialState.MISSING or identity.model_api_key is None:
        result = {
            "success": False,
            "code": "CONFIG_MISSING",
            "message": CONFIG_MISSING_MESSAGE,
        }
    else:
        result = dict(await client.test_connection(identity.model_api_key))
    return tool_success(result)


def register_connection_tools(mcp: FastMCP, client: MetaOnticClient) -> None:
    async def media_connection_test(ctx: Context) -> CallToolResult:
        return await execute_connection_test(ctx, client)

    register_strict_tool(
        mcp,
        name="media_connection_test",
        description=CONNECTION_TEST_DESCRIPTION,
        parameters=CONNECTION_TEST_SCHEMA,
        args_model=ConnectionTestArgs,
        fn=media_connection_test,
        annotations=ToolAnnotations(
            readOnlyHint=True,
            destructiveHint=False,
            idempotentHint=True,
            openWorldHint=True,
        ),
    )
