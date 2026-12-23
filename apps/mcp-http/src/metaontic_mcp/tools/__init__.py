"""MCP 工具注册入口。"""

from mcp.server.fastmcp import FastMCP

from ..config import Settings
from .system import register_system_tools


def register_tools(mcp: FastMCP, settings: Settings) -> None:
    """注册当前阶段允许的 Python 原生工具。"""
    register_system_tools(mcp, settings)


__all__ = ["register_tools"]
