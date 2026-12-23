"""MetaOntic Media HTTP MCP 基础服务。"""

from importlib.metadata import PackageNotFoundError, version

PACKAGE_NAME = "metaontic-mcp-http"
FALLBACK_VERSION = "0.1.0"


def get_version() -> str:
    """返回安装包版本；源码直接运行时使用后备版本。"""
    try:
        return version(PACKAGE_NAME)
    except PackageNotFoundError:
        return FALLBACK_VERSION


__version__ = get_version()

__all__ = ["FALLBACK_VERSION", "PACKAGE_NAME", "__version__", "get_version"]
