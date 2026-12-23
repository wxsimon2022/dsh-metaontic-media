"""基础探活工具。"""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Literal

from mcp.server.fastmcp import FastMCP
from mcp.types import ToolAnnotations
from pydantic import BaseModel

from .. import get_version
from ..config import Settings


class PingResult(BaseModel):
    status: Literal["ok"] = "ok"
    server_name: str
    version: str
    transport: Literal["streamable-http"] = "streamable-http"
    timestamp: str


def utc_now() -> str:
    """返回带 Z 后缀的 UTC ISO 8601 时间。"""
    return datetime.now(UTC).isoformat().replace("+00:00", "Z")


def register_system_tools(mcp: FastMCP, settings: Settings) -> None:
    @mcp.tool(
        name="system_ping",
        title="System Ping",
        description="检查 HTTP MCP 服务是否可达，返回服务名称、版本、传输方式和 UTC 时间。",
        annotations=ToolAnnotations(
            readOnlyHint=True,
            destructiveHint=False,
            idempotentHint=True,
            openWorldHint=False,
        ),
    )
    async def system_ping() -> PingResult:
        return PingResult(
            server_name=settings.server_name,
            version=get_version(),
            timestamp=utc_now(),
        )
