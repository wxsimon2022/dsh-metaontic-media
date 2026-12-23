"""命令行入口。"""

from __future__ import annotations

import argparse
import sys
from collections.abc import Sequence

import uvicorn

from . import get_version
from .config import Settings, SettingsError
from .server import create_app


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="metaontic-mcp-http",
        description="MetaOntic Media 独立 Streamable HTTP MCP 基础服务",
    )
    parser.add_argument("--host", help="覆盖 MCP_HOST")
    parser.add_argument("--port", type=int, help="覆盖 MCP_PORT")
    parser.add_argument("--path", help="覆盖 MCP_PATH")
    parser.add_argument("--log-level", help="覆盖 MCP_LOG_LEVEL")
    parser.add_argument("--check", action="store_true", help="校验配置后退出")
    parser.add_argument("--version", action="store_true", help="输出服务版本")
    return parser


def main(argv: Sequence[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    if args.version:
        print(get_version())
        return 0
    overrides: dict[str, object] = {}
    if args.host is not None:
        overrides["MCP_HOST"] = args.host
    if args.port is not None:
        overrides["MCP_PORT"] = args.port
    if args.path is not None:
        overrides["MCP_PATH"] = args.path
    if args.log_level is not None:
        overrides["MCP_LOG_LEVEL"] = args.log_level
    try:
        settings = Settings.from_env(overrides=overrides)
    except SettingsError as error:
        print(f"配置错误：{error}", file=sys.stderr)
        return 2
    if args.check:
        print(
            f"配置有效：{settings.server_name} "
            f"{settings.host}:{settings.port}{settings.path} "
            f"auth_mode={settings.auth_mode} env={settings.environment}"
        )
        return 0
    app = create_app(settings)
    uvicorn.run(
        app,
        host=settings.host,
        port=settings.port,
        log_level=settings.log_level.lower(),
        access_log=False,
        log_config=None,
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
