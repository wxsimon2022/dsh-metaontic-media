"""共享测试配置。"""

from __future__ import annotations

import json
import os
import socket
import subprocess
import sys
import threading
import time
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from dataclasses import dataclass, field
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

import httpx
import pytest

from metaontic_mcp.config import Settings

TEST_TOKEN = "test-token-0123456789abcdef"


@dataclass
class _MockModelState:
    status: int = 200
    body: Any = field(default_factory=lambda: {"data": []})
    delay: float = 0.0
    responder: Callable[[str], tuple[int, Any]] | None = None
    requests: list[dict[str, str]] = field(default_factory=list)
    lock: threading.Lock = field(default_factory=threading.Lock)


class _MockModelHandler(BaseHTTPRequestHandler):
    def do_GET(self) -> None:  # noqa: N802
        state: _MockModelState = self.server.mock_state  # type: ignore[attr-defined]
        authorization = self.headers.get("Authorization", "")
        with state.lock:
            state.requests.append(
                {"path": self.path, "authorization": authorization},
            )
            status = state.status
            body = state.body
            delay = state.delay
            responder = state.responder
        if responder is not None:
            status, body = responder(authorization)
        if delay > 0:
            time.sleep(delay)
        if isinstance(body, bytes):
            payload = body
        elif isinstance(body, str):
            payload = body.encode("utf-8")
        else:
            payload = json.dumps(body, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def log_message(self, format: str, *args: object) -> None:  # noqa: A002
        del format, args


class MockModelServer:
    """本地 Mock 模型服务，不访问外网，不产生真实计费请求。"""

    def __init__(self) -> None:
        self.state = _MockModelState()
        self._server = ThreadingHTTPServer(("127.0.0.1", 0), _MockModelHandler)
        self._server.mock_state = self.state  # type: ignore[attr-defined]
        self._thread = threading.Thread(target=self._server.serve_forever, daemon=True)
        self._thread.start()

    @property
    def base_url(self) -> str:
        host, port = self._server.server_address[:2]
        return f"http://{host}:{port}/v1"

    def set_response(self, status: int = 200, body: Any = None) -> None:
        with self.state.lock:
            self.state.status = status
            self.state.body = {"data": []} if body is None else body
            self.state.responder = None
            self.state.delay = 0.0

    def set_responder(self, responder: Callable[[str], tuple[int, Any]] | None) -> None:
        with self.state.lock:
            self.state.responder = responder

    def set_delay(self, delay: float) -> None:
        with self.state.lock:
            self.state.delay = delay

    def requests(self) -> list[dict[str, str]]:
        with self.state.lock:
            return list(self.state.requests)

    def clear_requests(self) -> None:
        with self.state.lock:
            self.state.requests.clear()

    def close(self) -> None:
        self._server.shutdown()
        self._server.server_close()
        self._thread.join(timeout=5)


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


@contextmanager
def _start_running_server(
    tmp_path_factory: pytest.TempPathFactory,
    extra_env: dict[str, str] | None = None,
) -> Iterator[RunningServer]:
    port = free_port()
    log_file = tmp_path_factory.mktemp("mcp-http") / "server.log"
    env = os.environ.copy()
    env.pop("MCP_MODEL_BASE_URL", None)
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
    if extra_env:
        env.update(extra_env)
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


@pytest.fixture(scope="module")
def running_server(tmp_path_factory: pytest.TempPathFactory) -> Iterator[RunningServer]:
    with _start_running_server(tmp_path_factory) as server:
        yield server


@pytest.fixture(scope="module")
def mock_model_server() -> Iterator[MockModelServer]:
    server = MockModelServer()
    try:
        yield server
    finally:
        server.close()


@pytest.fixture(scope="module")
def model_running_server(
    tmp_path_factory: pytest.TempPathFactory,
    mock_model_server: MockModelServer,
) -> Iterator[RunningServer]:
    with _start_running_server(
        tmp_path_factory,
        {
            "MCP_MODEL_BASE_URL": mock_model_server.base_url,
            "MCP_LOG_LEVEL": "DEBUG",
        },
    ) as server:
        yield server
