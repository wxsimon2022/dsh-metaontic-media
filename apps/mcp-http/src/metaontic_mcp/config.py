"""环境变量配置与校验。"""

from __future__ import annotations

import os
import re
from collections.abc import Mapping
from dataclasses import dataclass, field
from pathlib import Path
from urllib.parse import urlsplit, urlunsplit

from .sdk.models import DEFAULT_MODEL_BASE_URL

ALLOWED_LOG_LEVELS = ("DEBUG", "INFO", "WARNING", "ERROR", "CRITICAL")
ALLOWED_AUTH_MODES = ("bearer", "none", "model-key")
LOCAL_ENVIRONMENTS = frozenset({"local", "development", "test"})
DEFAULT_SERVER_NAME = "MetaOntic Media MCP HTTP"
DEFAULT_HOST = "127.0.0.1"
DEFAULT_PORT = 8000
DEFAULT_PATH = "/mcp"
DEFAULT_ENVIRONMENT = "production"
DEFAULT_LOG_LEVEL = "INFO"
DEFAULT_MAX_REQUEST_BODY_SIZE = 4 * 1024 * 1024
MIN_AUTH_TOKEN_LENGTH = 16
_ENVIRONMENT_RE = re.compile(r"^[a-z0-9_-]{1,32}$")
_PATH_SEGMENT_RE = re.compile(r"^[A-Za-z0-9._~-]+$")
_TRUE_VALUES = frozenset({"1", "true", "yes", "on"})
_FALSE_VALUES = frozenset({"0", "false", "no", "off"})


class SettingsError(ValueError):
    """配置错误；消息只包含变量名和约束，不包含密钥值。"""


@dataclass(frozen=True, slots=True)
class Settings:
    server_name: str = DEFAULT_SERVER_NAME
    host: str = DEFAULT_HOST
    port: int = DEFAULT_PORT
    path: str = DEFAULT_PATH
    model_base_url: str = DEFAULT_MODEL_BASE_URL
    auth_mode: str = "bearer"
    auth_token: str | None = field(default=None, repr=False)
    environment: str = DEFAULT_ENVIRONMENT
    log_level: str = DEFAULT_LOG_LEVEL
    log_file: Path | None = None
    allowed_hosts: tuple[str, ...] = ()
    allowed_origins: tuple[str, ...] = ()
    max_request_body_size: int = DEFAULT_MAX_REQUEST_BODY_SIZE
    json_response: bool = True
    stateless_http: bool = True

    @classmethod
    def from_env(
        cls,
        env: Mapping[str, str] | None = None,
        overrides: Mapping[str, object] | None = None,
    ) -> Settings:
        source = os.environ if env is None else env
        overrides = overrides or {}

        def raw(name: str, default: str | None = None) -> str | None:
            if name in overrides and overrides[name] is not None:
                return str(overrides[name])
            value = source.get(name)
            if value is None or value == "":
                return default
            return value

        server_name = (raw("MCP_SERVER_NAME", DEFAULT_SERVER_NAME) or "").strip()
        if not 1 <= len(server_name) <= 128:
            raise SettingsError("MCP_SERVER_NAME 长度必须为 1-128 个字符")

        host = (raw("MCP_HOST", DEFAULT_HOST) or "").strip()
        if not host or any(ch.isspace() for ch in host) or "://" in host or "/" in host:
            raise SettingsError("MCP_HOST 必须是合法监听地址，不能包含协议或路径")

        port = _parse_int(raw("MCP_PORT"), DEFAULT_PORT, "MCP_PORT")
        if not 1 <= port <= 65535:
            raise SettingsError("MCP_PORT 必须在 1-65535 之间")

        path = raw("MCP_PATH", DEFAULT_PATH) or DEFAULT_PATH
        _validate_path(path)

        environment = (raw("MCP_ENV", DEFAULT_ENVIRONMENT) or "").strip().lower()
        if not _ENVIRONMENT_RE.fullmatch(environment):
            raise SettingsError("MCP_ENV 只能包含 1-32 个 ASCII 字母、数字、下划线或连字符")

        model_base_url = _validate_model_base_url(
            (raw("MCP_MODEL_BASE_URL", DEFAULT_MODEL_BASE_URL) or "").strip(),
            environment,
        )

        auth_mode = (raw("MCP_AUTH_MODE", "bearer") or "").strip().lower()
        if auth_mode not in ALLOWED_AUTH_MODES:
            raise SettingsError("MCP_AUTH_MODE 必须是 bearer、none 或 model-key")

        token_raw = raw("MCP_AUTH_TOKEN")
        auth_token: str | None = None
        if auth_mode == "bearer":
            if token_raw is None or token_raw == "":
                raise SettingsError("MCP_AUTH_MODE=bearer 时必须设置 MCP_AUTH_TOKEN")
            if len(token_raw) < MIN_AUTH_TOKEN_LENGTH:
                raise SettingsError(f"MCP_AUTH_TOKEN 至少需要 {MIN_AUTH_TOKEN_LENGTH} 个字符")
            if any(ch.isspace() or ord(ch) < 32 or ord(ch) == 127 for ch in token_raw):
                raise SettingsError("MCP_AUTH_TOKEN 不能包含空白或控制字符")
            auth_token = token_raw
        elif auth_mode == "none" and environment not in LOCAL_ENVIRONMENTS:
            raise SettingsError("MCP_AUTH_MODE=none 仅允许 MCP_ENV 为 local、development 或 test")

        log_level = (raw("MCP_LOG_LEVEL", DEFAULT_LOG_LEVEL) or "").strip().upper()
        if log_level not in ALLOWED_LOG_LEVELS:
            raise SettingsError("MCP_LOG_LEVEL 必须是 DEBUG、INFO、WARNING、ERROR 或 CRITICAL")

        log_file_raw = raw("MCP_LOG_FILE")
        log_file = Path(log_file_raw).expanduser() if log_file_raw else None
        if log_file is not None and log_file.exists() and log_file.is_dir():
            raise SettingsError("MCP_LOG_FILE 不能指向目录")

        allowed_hosts = _parse_csv(raw("MCP_ALLOWED_HOSTS"), "MCP_ALLOWED_HOSTS")
        allowed_origins = _parse_csv(raw("MCP_ALLOWED_ORIGINS"), "MCP_ALLOWED_ORIGINS")

        max_body = _parse_int(
            raw("MCP_MAX_REQUEST_BODY_SIZE"),
            DEFAULT_MAX_REQUEST_BODY_SIZE,
            "MCP_MAX_REQUEST_BODY_SIZE",
        )
        if not 1 <= max_body <= 64 * 1024 * 1024:
            raise SettingsError("MCP_MAX_REQUEST_BODY_SIZE 必须在 1 到 67108864 字节之间")

        json_response = _parse_bool(raw("MCP_JSON_RESPONSE"), True, "MCP_JSON_RESPONSE")
        stateless_http = _parse_bool(raw("MCP_STATELESS_HTTP"), True, "MCP_STATELESS_HTTP")

        if auth_mode == "model-key":
            if not stateless_http:
                raise SettingsError("市场连接器要求 MCP_STATELESS_HTTP=true")
            if environment not in LOCAL_ENVIRONMENTS and not allowed_hosts:
                raise SettingsError("市场连接器必须设置 MCP_ALLOWED_HOSTS")
        return cls(
            server_name=server_name,
            host=host,
            port=port,
            path=path,
            model_base_url=model_base_url,
            auth_mode=auth_mode,
            auth_token=auth_token,
            environment=environment,
            log_level=log_level,
            log_file=log_file,
            allowed_hosts=allowed_hosts,
            allowed_origins=allowed_origins,
            max_request_body_size=max_body,
            json_response=json_response,
            stateless_http=stateless_http,
        )

    def public_dict(self) -> dict[str, object]:
        """返回可安全写入日志和就绪响应的配置摘要。"""
        return {
            "server_name": self.server_name,
            "host": self.host,
            "port": self.port,
            "path": self.path,
            "model_base_url": self.model_base_url,
            "auth_mode": self.auth_mode,
            "environment": self.environment,
            "log_level": self.log_level,
            "json_response": self.json_response,
            "stateless_http": self.stateless_http,
        }


def _parse_int(value: str | None, default: int, name: str) -> int:
    if value is None:
        return default
    try:
        return int(value)
    except ValueError as error:
        raise SettingsError(f"{name} 必须是整数") from error


def _parse_bool(value: str | None, default: bool, name: str) -> bool:
    if value is None:
        return default
    normalized = value.strip().lower()
    if normalized in _TRUE_VALUES:
        return True
    if normalized in _FALSE_VALUES:
        return False
    raise SettingsError(f"{name} 必须是 true/false、1/0、yes/no 或 on/off")


def _parse_csv(value: str | None, name: str) -> tuple[str, ...]:
    if not value:
        return ()
    items: list[str] = []
    for item in value.split(","):
        item = item.strip()
        if not item:
            continue
        if any(ch.isspace() for ch in item):
            raise SettingsError(f"{name} 不能包含空白")
        items.append(item)
    return tuple(items)


def _validate_path(path: str) -> None:
    if not path.startswith("/"):
        raise SettingsError("MCP_PATH 必须以 / 开头")
    if path != "/" and path.endswith("/"):
        raise SettingsError("MCP_PATH 不能以 / 结尾")
    if "//" in path:
        raise SettingsError("MCP_PATH 不能包含连续斜杠")
    if any(ch.isspace() for ch in path):
        raise SettingsError("MCP_PATH 不能包含空白")
    segments = [segment for segment in path.split("/") if segment]
    if any(not _PATH_SEGMENT_RE.fullmatch(segment) for segment in segments):
        raise SettingsError("MCP_PATH 只能包含字母、数字、点、下划线、连字符和斜杠")
    if path in {"/healthz", "/readyz"}:
        raise SettingsError("MCP_PATH 不能占用 /healthz 或 /readyz")


def _validate_model_base_url(value: str, environment: str) -> str:
    if not value or any(
        character.isspace() or ord(character) < 32 or ord(character) == 127 for character in value
    ):
        raise SettingsError("MCP_MODEL_BASE_URL 不能为空或包含空白、控制字符")
    parsed = urlsplit(value)
    if parsed.scheme not in {"https", "http"}:
        raise SettingsError("MCP_MODEL_BASE_URL 必须使用 https")
    if parsed.username or parsed.password:
        raise SettingsError("MCP_MODEL_BASE_URL 不能包含用户名或密码")
    if parsed.query or parsed.fragment:
        raise SettingsError("MCP_MODEL_BASE_URL 不能包含查询参数或片段")
    if not parsed.hostname:
        raise SettingsError("MCP_MODEL_BASE_URL 缺少主机名")
    if parsed.scheme == "http":
        if environment not in LOCAL_ENVIRONMENTS:
            raise SettingsError("MCP_MODEL_BASE_URL 仅在本地开发或测试环境允许 http")
        if parsed.hostname not in {"127.0.0.1", "localhost", "::1"}:
            raise SettingsError("MCP_MODEL_BASE_URL 的 http 仅允许本机地址")
    path = parsed.path.rstrip("/")
    if ".." in path.split("/"):
        raise SettingsError("MCP_MODEL_BASE_URL 路径不能包含 ..")
    return urlunsplit((parsed.scheme, parsed.netloc, path, "", ""))
