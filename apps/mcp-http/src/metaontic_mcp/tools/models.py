"""模型目录与账户可见性工具。"""

from __future__ import annotations

import asyncio
from typing import Any

from mcp.server.fastmcp import Context, FastMCP
from mcp.server.fastmcp.utilities.func_metadata import ArgModelBase
from mcp.types import CallToolResult, ToolAnnotations
from pydantic import ConfigDict

from ..context import CredentialState, identity_from_context
from ..sdk import MetaOnticClient, apply_account_visibility, list_local_models
from ..sdk.models import SEEDREAM_5_5
from ._strict import UNSET, register_strict_tool, tool_failure, tool_success

MODEL_LIST_DESCRIPTION = (
    "免费查询本地支持的模型、操作、适配能力和默认模型。默认离线；"
    "指定 checkAvailability 时查询账户可见性，不能证明调用权限。"
)

MODEL_LIST_SCHEMA: dict[str, Any] = {
    "$schema": "http://json-schema.org/draft-07/schema#",
    "type": "object",
    "properties": {
        "type": {
            "description": "按模型类型筛选，当前只有图片模型。",
            "type": "string",
            "enum": ["image", "video", "text"],
        },
        "operation": {
            "description": "按图片生成 generate 或编辑 edit 筛选。",
            "type": "string",
            "enum": ["generate", "edit"],
        },
        "checkAvailability": {
            "type": "boolean",
            "description": "仅用户要求核实账户时传 true。只请求模型列表，不验证付费调用。",
        },
    },
    "additionalProperties": False,
}


class ModelListArgs(ArgModelBase):
    model_config = ConfigDict(extra="forbid")
    checkAvailability: Any = UNSET
    type: Any = UNSET
    operation: Any = UNSET


def _parse_filters(
    check_availability: Any,
    model_type: Any,
    operation: Any,
) -> tuple[bool, str | None, str | None]:
    if check_availability is not UNSET and not isinstance(check_availability, bool):
        raise ValueError("checkAvailability")
    if model_type is not UNSET and (
        not isinstance(model_type, str) or model_type not in {"image", "video", "text"}
    ):
        raise ValueError("type")
    if operation is not UNSET and (
        not isinstance(operation, str) or operation not in {"generate", "edit"}
    ):
        raise ValueError("operation")
    return (
        check_availability if isinstance(check_availability, bool) else False,
        model_type if isinstance(model_type, str) else None,
        operation if isinstance(operation, str) else None,
    )


async def execute_model_list(
    check_availability: Any,
    model_type: Any,
    operation: Any,
    context: Context | object | None,
    client: MetaOnticClient,
    *,
    market: bool = False,
) -> CallToolResult:
    try:
        checked, type_filter, operation_filter = _parse_filters(
            check_availability,
            model_type,
            operation,
        )
    except ValueError:
        return tool_failure("INVALID_ARGUMENT", "输入参数无效")

    local = list_local_models(model_type=type_filter, operation=operation_filter)
    if market:
        # 市场模式仅接受同账户已导入或已生成的图片。
        local["models"] = [m for m in local["models"] if m["id"] == SEEDREAM_5_5]
        for model in local["models"]:
            model["operations"] = ["generate", "edit"]
            model["capabilities"].update(
                operations=["generate", "edit"],
                inputMediaTypes=["image"],
                referenceSource="historyTask",
                imageToImage=True,
                multiImage=True,
                maxReferences=4,
                maxInputImages=4,
            )
    if not checked:
        return tool_success(local)

    identity = identity_from_context(context)
    visible_ids: set[str] | None = None
    if identity.credential_state is CredentialState.INVALID:
        status = "INVALID_API_KEY"
    elif identity.credential_state is CredentialState.MISSING or identity.model_api_key is None:
        status = "CONFIG_MISSING"
    else:
        try:
            result = await client.test_connection(identity.model_api_key)
        except asyncio.CancelledError:
            raise
        except Exception:
            result = None
        if result and result.get("success") and isinstance(result.get("models"), list):
            visible_ids = set(result["models"])
            status = "checked"
        elif result and isinstance(result.get("code"), str):
            status = str(result["code"])
        else:
            status = "SERVICE_UNAVAILABLE"
    return tool_success(apply_account_visibility(local, visible_ids, status))


def register_model_tools(mcp: FastMCP, client: MetaOnticClient, *, market: bool = False) -> None:
    async def media_model_list(
        checkAvailability: Any = UNSET,
        type: Any = UNSET,
        operation: Any = UNSET,
        ctx: Context | None = None,
    ) -> CallToolResult:
        return await execute_model_list(
            checkAvailability,
            type,
            operation,
            ctx,
            client,
            market=market,
        )

    register_strict_tool(
        mcp,
        name="media_model_list",
        description="仅支持 Seedream 5.5 文生图和预览转高清。可查账户可见性，不验证付费权限。"
        if market
        else MODEL_LIST_DESCRIPTION,
        parameters=MODEL_LIST_SCHEMA,
        args_model=ModelListArgs,
        fn=media_model_list,
        annotations=ToolAnnotations(
            readOnlyHint=True,
            destructiveHint=False,
            idempotentHint=True,
            openWorldHint=True,
        ),
    )
