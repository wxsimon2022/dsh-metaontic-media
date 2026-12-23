"""配置与 CLI 测试。"""

from __future__ import annotations

import pytest

from metaontic_mcp import get_version
from metaontic_mcp.__main__ import main
from metaontic_mcp.config import (
    DEFAULT_HOST,
    DEFAULT_MAX_REQUEST_BODY_SIZE,
    DEFAULT_PATH,
    DEFAULT_PORT,
    MIN_AUTH_TOKEN_LENGTH,
    Settings,
    SettingsError,
)
from metaontic_mcp.sdk import DEFAULT_MODEL_BASE_URL

TOKEN = "a" * MIN_AUTH_TOKEN_LENGTH


def test_default_values_with_token() -> None:
    settings = Settings.from_env(env={"MCP_AUTH_TOKEN": TOKEN})

    assert settings.server_name == "MetaOntic Media MCP HTTP"
    assert settings.host == DEFAULT_HOST
    assert settings.port == DEFAULT_PORT
    assert settings.path == DEFAULT_PATH
    assert settings.model_base_url == DEFAULT_MODEL_BASE_URL
    assert settings.auth_mode == "bearer"
    assert settings.auth_token == TOKEN
    assert settings.environment == "production"
    assert settings.log_level == "INFO"
    assert settings.max_request_body_size == DEFAULT_MAX_REQUEST_BODY_SIZE
    assert settings.json_response is True
    assert settings.stateless_http is True


def test_missing_token_is_rejected() -> None:
    with pytest.raises(SettingsError, match="MCP_AUTH_TOKEN"):
        Settings.from_env(env={})


@pytest.mark.parametrize("token", ["", "short", " " * 20, "valid token with spaces"])
def test_invalid_token_is_rejected(token: str) -> None:
    with pytest.raises(SettingsError, match="MCP_AUTH_TOKEN"):
        Settings.from_env(env={"MCP_AUTH_TOKEN": token})


def test_auth_none_requires_local_environment() -> None:
    with pytest.raises(SettingsError, match="MCP_AUTH_MODE=none"):
        Settings.from_env(env={"MCP_AUTH_MODE": "none"})

    settings = Settings.from_env(env={"MCP_AUTH_MODE": "none", "MCP_ENV": "test"})
    assert settings.auth_mode == "none"
    assert settings.auth_token is None


@pytest.mark.parametrize(
    ("name", "value", "message"),
    [
        ("MCP_PORT", "0", "MCP_PORT"),
        ("MCP_PORT", "65536", "MCP_PORT"),
        ("MCP_PORT", "abc", "MCP_PORT"),
        ("MCP_PATH", "mcp", "MCP_PATH"),
        ("MCP_PATH", "/mcp/", "MCP_PATH"),
        ("MCP_PATH", "/healthz", "MCP_PATH"),
        ("MCP_LOG_LEVEL", "TRACE", "MCP_LOG_LEVEL"),
        ("MCP_JSON_RESPONSE", "maybe", "MCP_JSON_RESPONSE"),
        ("MCP_STATELESS_HTTP", "maybe", "MCP_STATELESS_HTTP"),
        ("MCP_MAX_REQUEST_BODY_SIZE", "0", "MCP_MAX_REQUEST_BODY_SIZE"),
        ("MCP_ALLOWED_HOSTS", "localhost, bad host", "MCP_ALLOWED_HOSTS"),
        ("MCP_MODEL_BASE_URL", "http://example.com/v1", "MCP_MODEL_BASE_URL"),
        ("MCP_MODEL_BASE_URL", "https://user:pass@example.com/v1", "MCP_MODEL_BASE_URL"),
        ("MCP_MODEL_BASE_URL", "https://example.com/v1?x=1", "MCP_MODEL_BASE_URL"),
        ("MCP_MODEL_BASE_URL", "https://example.com/v1#fragment", "MCP_MODEL_BASE_URL"),
        ("MCP_MODEL_BASE_URL", "https://example.com/v1/../v2", "MCP_MODEL_BASE_URL"),
    ],
)
def test_invalid_configuration_is_rejected(name: str, value: str, message: str) -> None:
    with pytest.raises(SettingsError, match=message):
        Settings.from_env(env={"MCP_AUTH_TOKEN": TOKEN, name: value})


def test_cli_overrides_and_public_summary() -> None:
    settings = Settings.from_env(
        env={"MCP_AUTH_TOKEN": TOKEN},
        overrides={
            "MCP_HOST": "127.0.0.1",
            "MCP_PORT": 9001,
            "MCP_PATH": "/custom",
            "MCP_LOG_LEVEL": "debug",
        },
    )

    assert settings.port == 9001
    assert settings.path == "/custom"
    assert settings.log_level == "DEBUG"
    summary = settings.public_dict()
    assert "auth_token" not in summary
    assert summary["model_base_url"] == DEFAULT_MODEL_BASE_URL
    assert TOKEN not in repr(settings)
    assert TOKEN not in repr(settings.public_dict())


def test_model_base_url_allows_local_http_only_in_local_environments() -> None:
    settings = Settings.from_env(
        env={
            "MCP_ENV": "test",
            "MCP_AUTH_TOKEN": TOKEN,
            "MCP_MODEL_BASE_URL": "http://127.0.0.1:18080/v1/",
        }
    )
    assert settings.model_base_url == "http://127.0.0.1:18080/v1"

    with pytest.raises(SettingsError, match="MCP_MODEL_BASE_URL"):
        Settings.from_env(
            env={
                "MCP_ENV": "test",
                "MCP_AUTH_TOKEN": TOKEN,
                "MCP_MODEL_BASE_URL": "http://example.com/v1",
            }
        )


def test_cli_check_and_version(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    monkeypatch.setenv("MCP_AUTH_TOKEN", TOKEN)

    assert main(["--check"]) == 0
    assert "配置有效" in capsys.readouterr().out
    assert main(["--version"]) == 0
    assert capsys.readouterr().out.strip() == get_version()


def test_cli_invalid_config_does_not_echo_secret(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    secret = "short-secret"
    monkeypatch.setenv("MCP_AUTH_TOKEN", secret)

    assert main(["--check"]) == 2
    captured = capsys.readouterr()
    assert "配置错误" in captured.err
    assert secret not in captured.err
