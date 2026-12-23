"""严格工具输入校验与 TypeScript MCP 兼容结果包装。"""

from __future__ import annotations

import asyncio
import inspect
import json
import logging
from collections.abc import Callable
from typing import Any

from mcp.server.fastmcp import FastMCP
from mcp.server.fastmcp.tools.base import Tool
from mcp.server.fastmcp.utilities.func_metadata import ArgModelBase, FuncMetadata
from mcp.types import CallToolResult, TextContent, ToolAnnotations
from pydantic import ValidationError

LOGGER = logging.getLogger("metaontic_mcp.tools")
UNSET = object()


class StrictTool(Tool):
    """在 FastMCP 1.30 上保留 TS 契约的严格参数校验和结构化错误。"""

    async def run(
        self,
        arguments: dict[str, Any],
        context: Any = None,
        convert_result: bool = False,
    ) -> Any:
        del convert_result
        try:
            parsed = self.fn_metadata.arg_model.model_validate(arguments)
            kwargs = parsed.model_dump_one_level()
            if self.context_kwarg is not None:
                kwargs[self.context_kwarg] = context
            result = self.fn(**kwargs)
            if inspect.isawaitable(result):
                return await result
            return result
        except asyncio.CancelledError:
            raise
        except ValidationError:
            return tool_failure("INVALID_ARGUMENT", "输入参数无效")
        except Exception as error:
            LOGGER.error(
                "tool execution failed name=%s error_type=%s",
                self.name,
                type(error).__name__,
            )
            return tool_failure("TOOL_EXECUTION_FAILED", "工具执行失败")


def register_strict_tool(
    mcp: FastMCP,
    *,
    name: str,
    description: str,
    parameters: dict[str, Any],
    args_model: type[ArgModelBase],
    fn: Callable[..., Any],
    annotations: ToolAnnotations | None = None,
) -> None:
    """注册与 TypeScript 契约一致的参数 Schema 和错误包装。"""
    tool = StrictTool(
        fn=fn,
        name=name,
        description=description,
        parameters=parameters,
        fn_metadata=FuncMetadata(arg_model=args_model),
        is_async=inspect.iscoroutinefunction(fn),
        context_kwarg="ctx",
        annotations=annotations,
    )
    mcp._tool_manager._tools[name] = tool  # noqa: SLF001


def _result(payload: dict[str, Any], *, is_error: bool) -> CallToolResult:
    return CallToolResult(
        content=[
            TextContent(
                type="text",
                text=json.dumps(payload, ensure_ascii=False, separators=(",", ":")),
            )
        ],
        structuredContent=payload,
        isError=is_error,
    )


def tool_success(data: Any) -> CallToolResult:
    return _result({"success": True, "data": data}, is_error=False)


def tool_failure(code: str, message: str) -> CallToolResult:
    return _result(
        {"success": False, "error": {"code": code, "message": message}},
        is_error=True,
    )
