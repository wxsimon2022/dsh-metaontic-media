"""MetaOntic Python SDK 单元测试。"""

from __future__ import annotations

import asyncio
import json

import httpx
import pytest

from metaontic_mcp.sdk import (
    AuthenticationError,
    ClientClosedError,
    InvalidApiKeyFormatError,
    InvalidArgumentError,
    InvalidResponseError,
    MetaOnticClient,
    MetaOnticSDKError,
    NetworkError,
    PermissionDeniedError,
    RateLimitError,
    RequestTimeoutError,
    UnexpectedStatusError,
    UpstreamServiceError,
    normalize_api_key,
    parse_visible_models,
    sanitize_message,
)

SECRET = "model-secret-key-0123456789"


def make_client(
    handler: object,
    **kwargs: object,
) -> MetaOnticClient:
    return MetaOnticClient(
        base_url="https://ai.bileego.com/v1",
        transport=httpx.MockTransport(handler),  # type: ignore[arg-type]
        retry_backoff=0,
        **kwargs,
    )


async def test_client_lifecycle_headers_and_connection_result() -> None:
    seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return httpx.Response(200, json={"data": [{"id": "model-a"}]})

    client = make_client(handler)
    assert client.is_closed is False
    assert SECRET not in repr(client)
    async with client:
        result = await client.test_connection(SECRET)
    assert client.is_closed is True
    await client.close()
    assert result == {
        "success": True,
        "code": "SUCCESS",
        "message": "MetaOntic AI 连接成功",
        "httpStatus": 200,
        "models": ["model-a"],
    }

    request = seen[0]
    assert request.method == "GET"
    assert str(request.url) == "https://ai.bileego.com/v1/models"
    assert request.headers["authorization"] == f"Bearer {SECRET}"
    assert request.headers["accept"] == "application/json"
    assert request.headers["cache-control"] == "no-store"
    assert request.headers["user-agent"].startswith("metaontic-mcp-http/")

    with pytest.raises(ClientClosedError):
        await client.list_models(SECRET)
    with pytest.raises(ClientClosedError):
        async with client:
            pass


async def test_blank_and_malformed_keys_do_not_send_requests() -> None:
    calls = 0

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal calls
        calls += 1
        return httpx.Response(200, json={"data": []})

    client = make_client(handler)
    try:
        missing = await client.test_connection("   ")
        invalid = await client.test_connection("bad key")
        assert missing["code"] == "CONFIG_MISSING"
        assert invalid["code"] == "INVALID_API_KEY"
        assert invalid["message"] == "API Key 格式无效"
        assert calls == 0
    finally:
        await client.close()


def test_parse_visible_models_filters_and_dedupes() -> None:
    payload = {
        "data": [
            {"id": "model-a"},
            {"id": "model-a"},
            {"id": "sk-should-be-filtered"},
            {"id": f"contains-{SECRET}"},
            {"id": "model-b"},
            {"id": "bad/id?query"},
            {"id": 123},
            None,
        ]
    }
    assert parse_visible_models(payload, SECRET) == ["model-a", "model-b"]


@pytest.mark.parametrize(
    "payload",
    [
        [],
        {},
        {"data": {}},
        {"data": [], "error": None},
        {"data": "not-a-list"},
    ],
)
def test_parse_visible_models_rejects_invalid_shapes(payload: object) -> None:
    with pytest.raises(InvalidResponseError):
        parse_visible_models(payload, SECRET)


@pytest.mark.parametrize(
    ("status", "error_type", "code", "connection_code"),
    [
        (400, InvalidArgumentError, "INVALID_ARGUMENT", "INVALID_RESPONSE"),
        (401, AuthenticationError, "INVALID_API_KEY", "INVALID_API_KEY"),
        (403, PermissionDeniedError, "PERMISSION_DENIED", "PERMISSION_DENIED"),
        (429, RateLimitError, "RATE_LIMITED", "RATE_LIMITED"),
        (408, RequestTimeoutError, "TIMEOUT", "TIMEOUT"),
        (504, RequestTimeoutError, "TIMEOUT", "TIMEOUT"),
        (500, UpstreamServiceError, "SERVICE_UNAVAILABLE", "SERVICE_UNAVAILABLE"),
        (503, UpstreamServiceError, "SERVICE_UNAVAILABLE", "SERVICE_UNAVAILABLE"),
        (302, InvalidResponseError, "INVALID_RESPONSE", "INVALID_RESPONSE"),
        (418, UnexpectedStatusError, "INVALID_RESPONSE", "INVALID_RESPONSE"),
    ],
)
async def test_status_errors_are_classified_without_leaking_key(
    status: int,
    error_type: type[Exception],
    code: str,
    connection_code: str,
) -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(status, json={"error": "must not be echoed"})

    client = make_client(handler)
    try:
        with pytest.raises(error_type) as caught:
            await client.list_models(SECRET)
        assert isinstance(caught.value, MetaOnticSDKError)
        assert caught.value.code == code
        assert caught.value.http_status == status
        assert SECRET not in str(caught.value)

        result = await client.test_connection(SECRET)
        assert result["success"] is False
        assert result["code"] == connection_code
        assert result.get("httpStatus") == status
        assert SECRET not in json.dumps(result)
    finally:
        await client.close()


@pytest.mark.parametrize(
    ("error", "error_type", "connection_code"),
    [
        (httpx.ConnectError("offline"), NetworkError, "NETWORK_ERROR"),
        (httpx.ReadTimeout("late"), RequestTimeoutError, "TIMEOUT"),
    ],
)
async def test_network_and_timeout_errors_are_classified(
    error: Exception,
    error_type: type[Exception],
    connection_code: str,
) -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        raise error

    client = make_client(handler)
    try:
        with pytest.raises(error_type):
            await client.list_models(SECRET)
        result = await client.test_connection(SECRET)
        assert result["code"] == connection_code
        assert SECRET not in json.dumps(result)
    finally:
        await client.close()


@pytest.mark.parametrize(
    "body",
    [
        b"not-json",
        b"[]",
        b'{"data":"not-a-list"}',
        b'{"data":[],"error":null}',
    ],
)
async def test_invalid_json_and_response_shapes_are_classified(body: bytes) -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, content=body)

    client = make_client(handler)
    try:
        with pytest.raises(InvalidResponseError):
            await client.list_models(SECRET)
        result = await client.test_connection(SECRET)
        assert result["code"] == "INVALID_RESPONSE"
        assert result.get("httpStatus") == 200
    finally:
        await client.close()


async def test_read_only_retries_are_explicit_bounded_and_never_retry_auth_errors() -> None:
    calls = 0
    sleeps: list[float] = []

    async def sleeper(delay: float) -> None:
        sleeps.append(delay)

    def transient_handler(request: httpx.Request) -> httpx.Response:
        nonlocal calls
        calls += 1
        if calls < 3:
            return httpx.Response(503, json={})
        return httpx.Response(200, json={"data": [{"id": "model-a"}]})

    client = make_client(transient_handler, sleep=sleeper)
    try:
        result = await client.test_connection(SECRET, retries=2)
        assert result["success"] is True
        assert calls == 3
        assert len(sleeps) == 2
    finally:
        await client.close()

    calls = 0
    client = make_client(transient_handler)
    try:
        result = await client.test_connection(SECRET)
        assert result["code"] == "SERVICE_UNAVAILABLE"
        assert calls == 1
    finally:
        await client.close()

    auth_calls = 0

    def auth_handler(request: httpx.Request) -> httpx.Response:
        nonlocal auth_calls
        auth_calls += 1
        return httpx.Response(401, json={})

    client = make_client(auth_handler)
    try:
        result = await client.test_connection(SECRET, retries=2)
        assert result["code"] == "INVALID_API_KEY"
        assert auth_calls == 1
    finally:
        await client.close()

    client = make_client(transient_handler)
    try:
        with pytest.raises(InvalidArgumentError):
            await client.list_models(SECRET, retries=3)
    finally:
        await client.close()


async def test_request_cancellation_propagates() -> None:
    started = asyncio.Event()

    async def handler(request: httpx.Request) -> httpx.Response:
        started.set()
        await asyncio.Event().wait()
        return httpx.Response(200, json={"data": []})

    client = make_client(handler)
    task = asyncio.create_task(client.list_models(SECRET))
    await started.wait()
    task.cancel()
    with pytest.raises(asyncio.CancelledError):
        await task
    await client.close()


async def test_concurrent_calls_keep_api_keys_isolated() -> None:
    async def handler(request: httpx.Request) -> httpx.Response:
        key = request.headers["authorization"].removeprefix("Bearer ")
        index = key.removeprefix("key-")
        await asyncio.sleep(0.01)
        return httpx.Response(200, json={"data": [{"id": f"model-{index}"}]})

    client = make_client(handler)
    try:
        results = await asyncio.gather(*(client.list_models(f"key-{index}") for index in range(10)))
        for index, models in enumerate(results):
            assert models == [f"model-{index}"]
    finally:
        await client.close()


def test_sensitive_information_is_redacted() -> None:
    message = f"Authorization: Bearer {SECRET} api_key={SECRET}"
    redacted = sanitize_message(message, SECRET)
    assert SECRET not in redacted
    assert "[已隐藏]" in redacted
    assert normalize_api_key(f"  {SECRET}  ") == SECRET
    assert normalize_api_key("   ") == ""
    with pytest.raises(InvalidApiKeyFormatError):
        normalize_api_key("bad key")
    with pytest.raises(InvalidApiKeyFormatError):
        normalize_api_key("bad\nkey")
    with pytest.raises(InvalidApiKeyFormatError):
        normalize_api_key("密钥")
    with pytest.raises(InvalidApiKeyFormatError):
        normalize_api_key("a" * 5000)
