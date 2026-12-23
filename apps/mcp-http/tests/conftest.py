"""共享测试配置。"""

from __future__ import annotations

import os
import socket
import subprocess
import sys
import time
from collections.abc import Iterator
from dataclasses import dataclass
from pathlib import Path

import httpx
import pytest

from metaontic_mcp.config import Settings

TEST_TOKEN = "test-token-0123456789abcdef"


@pytest.fixture
def settings() -> Settings:
    return Settings.from_env(
        env={
            "MCP_ENV": "test",
            "MCP_AUTH_MODE": "bearer",
            "MCP_AUTH_TOKEN": TEST_TOKEN,
            "MCP_LOG_LEVEL": "WARNING",
        }
    )


def free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind(("127.0.0.1", 0))
        return int(sock.getsockname()[1])


@dataclass(frozen=True, slots=True)
class RunningServer:
    base_url: str
    mcp_url: str
    token: str
    process: subprocess.Popen[str]
    log_file: Path

    def stderr_text(self) -> str:
        if self.process.stderr is None:
            return ""
        if self.process.poll() is not None:
            return self.process.stderr.read()
        return ""


def _wait_until_ready(process: subprocess.Popen[str], base_url: str) -> None:
    deadline = time.monotonic() + 15
    with httpx.Client(trust_env=False, timeout=0.5) as client:
        while time.monotonic() < deadline:
            if process.poll() is not None:
                stderr = process.stderr.read() if process.stderr else ""
                raise RuntimeError(f"HTTP MCP 服务提前退出：{stderr}")
            try:
                response = client.get(base_url + "/readyz")
                if response.status_code == 200:
                    return
            except httpx.HTTPError:
                pass
            time.sleep(0.1)
    raise RuntimeError("等待 HTTP MCP 服务就绪超时")


@pytest.fixture(scope="module")
def running_server(tmp_path_factory: pytest.TempPathFactory) -> Iterator[RunningServer]:
    port = free_port()
    log_file = tmp_path_factory.mktemp("mcp-http") / "server.log"
    env = os.environ.copy()
    env.update(
        {
            "MCP_HOST": "127.0.0.1",
            "MCP_PORT": str(port),
            "MCP_PATH": "/mcp",
            "MCP_ENV": "test",
            "MCP_AUTH_MODE": "bearer",
            "MCP_AUTH_TOKEN": TEST_TOKEN,
            "MCP_LOG_LEVEL": "WARNING",
            "MCP_LOG_FILE": str(log_file),
        }
    )
    process = subprocess.Popen(
        [sys.executable, "-m", "metaontic_mcp"],
        env=env,
        cwd=Path(__file__).resolve().parents[1],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.PIPE,
        text=True,
    )
    base_url = f"http://127.0.0.1:{port}"
    try:
        _wait_until_ready(process, base_url)
        yield RunningServer(
            base_url=base_url,
            mcp_url=base_url + "/mcp",
            token=TEST_TOKEN,
            process=process,
            log_file=log_file,
        )
    finally:
        if process.poll() is None:
            process.terminate()
            try:
                process.wait(timeout=10)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait(timeout=10)
        if process.stderr is not None:
            process.stderr.close()
