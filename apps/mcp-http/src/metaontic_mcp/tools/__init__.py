"""MCP 工具注册入口。"""

from mcp.server.fastmcp import FastMCP

from ..config import Settings
from ..sdk import MetaOnticClient
from .connection import register_connection_tools
from .models import register_model_tools
from .system import register_system_tools


def register_tools(mcp: FastMCP, settings: Settings, client: MetaOnticClient) -> None:
    """注册当前阶段允许的 Python 原生工具。"""
    register_system_tools(mcp, settings)
    register_connection_tools(mcp, client)
    register_model_tools(mcp, client, market=settings.auth_mode == "model-key")


__all__ = ["register_tools"]
