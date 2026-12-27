"""用临时目录执行部署预检，禁用真实网络和文件同步。"""

import shutil
import subprocess
from pathlib import Path

import pytest


@pytest.mark.parametrize(
    ("domain", "previous", "requested", "expected"),
    [
        ("m.hadloop.com", None, "", "model-key"),
        ("m.hadloop.com", "model-key", "", "model-key"),
        ("m.hadloop.com", "bearer", "", "blocked"),
        ("m.hadloop.com", "bearer", "--market", "model-key"),
        ("m.hadloop.com", "bearer", "preserve", "bearer"),
        ("m.hadloop.com", "model-key", "bearer", "bearer"),
        ("example.org", None, "", "bearer"),
        ("example.org", "model-key", "", "blocked"),
    ],
)
def test_isolated_deploy_preflight(tmp_path, domain, previous, requested, expected):
    script = Path(__file__).parents[1] / "deploy.sh"
    target = tmp_path / "remote"
    target.mkdir()
    if previous:
        (target / ".env").write_text(f"MCP_AUTH_MODE={previous}\n")
    for name in ("bash", "dirname", "sed", "tail"):
        (tmp_path / name).symlink_to(shutil.which(name))
    for name in ("ssh", "rsync", "nginx", "pgrep", "systemctl", "curl", "openssl", "uv"):
        body = "exit 0"
        if name == "ssh":
            body = 'exec bash -c "${!#}"'
        if name == "rsync":
            body = "echo sync-reached"
        path = tmp_path / name
        path.write_text("#!/bin/bash\n" + body + "\n")
        path.chmod(0o700)
    args = ["bash", str(script), "--dry-run"]
    env = {"PATH": str(tmp_path), "DEPLOY_PATH": str(target), "DOMAIN": domain}
    if requested == "--market":
        args.append(requested)
    elif requested:
        env["MCP_AUTH_MODE"] = requested
    result = subprocess.run(args, env=env, text=True, capture_output=True, check=False)
    if expected == "blocked":
        assert result.returncode != 0 and "sync-reached" not in result.stdout
        assert "--market" in result.stderr or "域名不一致" in result.stderr
    else:
        assert result.returncode == 0, result.stderr
        assert f"鉴权模式 {expected}" in result.stdout and "sync-reached" in result.stdout
    if previous:
        assert (target / ".env").read_text() == f"MCP_AUTH_MODE={previous}\n"
    else:
        assert not (target / ".env").exists()


def test_preflight_keeps_remote_variables_literal(tmp_path):
    script = Path(__file__).parents[1] / "deploy.sh"
    # 仅验证 SSH 预检。误执行同步应立即失败。
    rsync = tmp_path / "rsync"
    rsync.write_text("#!/bin/bash\nexit 99\n")
    rsync.chmod(0o700)
    ssh = tmp_path / "ssh"
    ssh.write_text('#!/bin/bash\ncat > "$CAPTURE"\nexit 42\n')
    ssh.chmod(0o700)
    capture = tmp_path / "remote.sh"
    result = subprocess.run(
        ["/bin/bash", str(script), "--dry-run"],
        env={"PATH": f"{tmp_path}:/usr/bin:/bin", "CAPTURE": str(capture), "cmd": "local-only"},
        text=True,
        capture_output=True,
        check=False,
    )
    assert result.returncode == 42, result.stderr
    assert 'command -v "$cmd"' in capture.read_text()
    assert "同步源码" not in result.stdout


@pytest.mark.parametrize("legacy", [True, False])
def test_market_settings_on_disk(tmp_path, legacy):
    script = (Path(__file__).parents[1] / "deploy.sh").read_text()
    # 只执行生成配置的片段，不触发任何远程连接、安装或服务操作。
    start = script.index('ENV_FILE="$DEPLOY_PATH/.env"')
    end = script.index("unset token token_line", start)
    env_file = tmp_path / ".env"
    if legacy:
        env_file.write_text(
            "MCP_AUTH_MODE=bearer\nMCP_STATELESS_HTTP=false\nMCP_AUTH_TOKEN=existing-test-token\n"
        )
    subprocess.run(
        ["bash", "-euc", script[start:end]],
        env={
            "DEPLOY_PATH": str(tmp_path),
            "DOMAIN": "m.hadloop.com",
            "MODE": "model-key",
            "MCP_MODEL_BASE_URL": "https://example.org/v1",
            "MCP_LOG_LEVEL": "INFO",
            "MCP_PORT": "8000",
            "MCP_SERVER_NAME": "test",
        },
        check=True,
    )
    lines = env_file.read_text().splitlines()
    assert "MCP_AUTH_MODE=model-key" in lines and "MCP_AUTH_MODE=bearer" not in lines
    assert "MCP_STATELESS_HTTP=true" in lines
    if legacy:
        assert "MCP_AUTH_TOKEN=existing-test-token" in lines
    assert env_file.stat().st_mode & 0o777 == 0o600
