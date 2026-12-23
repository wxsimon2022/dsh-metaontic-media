"""MetaOntic AI 异步模型服务客户端。"""

from __future__ import annotations

import asyncio
import json
import logging
import time
from collections.abc import Awaitable, Callable
from typing import Any

import httpx

from .. import get_version
from .errors import (
    CONFIG_MISSING_MESSAGE,
    AuthenticationError,
    ClientClosedError,
    ConfigMissingError,
    ConnectionTestResult,
    InvalidApiKeyFormatError,
    InvalidArgumentError,
    InvalidResponseError,
    MetaOnticSDKError,
    NetworkError,
    PermissionDeniedError,
    RateLimitError,
    RedirectError,
    RequestTimeoutError,
    UnexpectedStatusError,
    UpstreamServiceError,
)
from .models import DEFAULT_MODEL_BASE_URL, parse_visible_models
from .security import normalize_api_key

LOGGER = logging.getLogger("metaontic_mcp.sdk")
DEFAULT_TIMEOUT_SECONDS = 10.0
MAX_READ_RETRIES = 2


class MetaOnticClient:
    """可复用连接池的异步客户端；API Key 按请求传入，不保存在客户端实例。"""

    def __init__(
        self,
        base_url: str = DEFAULT_MODEL_BASE_URL,
        *,
        timeout: float = DEFAULT_TIMEOUT_SECONDS,
        max_connections: int = 100,
        max_keepalive_connections: int = 20,
        transport: httpx.AsyncBaseTransport | None = None,
        retry_backoff: float = 0.2,
        sleep: Callable[[float], Awaitable[None]] = asyncio.sleep,
        user_agent: str | None = None,
    ) -> None:
        self._base_url = base_url.rstrip("/") + "/"
        self._retry_backoff = max(0.0, retry_backoff)
        self._sleep = sleep
        self._client = httpx.AsyncClient(
            base_url=self._base_url,
            timeout=httpx.Timeout(timeout),
            limits=httpx.Limits(
                max_connections=max_connections,
                max_keepalive_connections=max_keepalive_connections,
            ),
            headers={
                "Accept": "application/json",
                "User-Agent": user_agent or f"metaontic-mcp-http/{get_version()}",
            },
            follow_redirects=False,
            trust_env=False,
            transport=transport,
        )

    def __repr__(self) -> str:
        return f"MetaOnticClient(base_url={self._base_url!r}, closed={self.is_closed})"

    @property
    def is_closed(self) -> bool:
        return self._client.is_closed

    async def __aenter__(self) -> MetaOnticClient:
        if self.is_closed:
            raise ClientClosedError()
        return self

    async def __aexit__(self, exc_type: object, exc: object, tb: object) -> None:
        await self.close()

    async def close(self) -> None:
        if not self._client.is_closed:
            await self._client.aclose()

    async def list_models(self, api_key: str | None, *, retries: int = 0) -> list[str]:
        """查询当前 API Key 可见模型；仅此只读请求支持有限重试。"""
        key = self._require_key(api_key)
        payload = await self._get_json("models", key, retries=retries)
        return parse_visible_models(payload, key)

    async def test_connection(
        self,
        api_key: str | None,
        *,
        retries: int = 0,
    ) -> ConnectionTestResult:
        """验证服务连通性和 API Key 可访问性，不执行任何计费生成请求。"""
        try:
            key = normalize_api_key(api_key)
        except InvalidApiKeyFormatError:
            return {
                "success": False,
                "code": "INVALID_API_KEY",
                "message": "API Key 格式无效",
            }
        if not key:
            return {
                "success": False,
                "code": "CONFIG_MISSING",
                "message": CONFIG_MISSING_MESSAGE,
            }
        try:
            models = await self.list_models(key, retries=retries)
        except MetaOnticSDKError as error:
            result: ConnectionTestResult = {
                "success": False,
                "code": error.connection_status,
                "message": error.message,
            }
            if error.http_status is not None:
                result["httpStatus"] = error.http_status
            return result
        return {
            "success": True,
            "code": "SUCCESS",
            "message": "MetaOntic AI 连接成功",
            "httpStatus": 200,
            "models": models,
        }

    def _require_key(self, api_key: str | None) -> str:
        key = normalize_api_key(api_key)
        if not key:
            raise ConfigMissingError()
        return key

    async def _get_json(self, path: str, api_key: str, *, retries: int) -> Any:
        if (
            not isinstance(retries, int)
            or isinstance(retries, bool)
            or not 0 <= retries <= MAX_READ_RETRIES
        ):
            raise InvalidArgumentError("请求重试次数无效")
        if self.is_closed:
            raise ClientClosedError()
        attempts = retries + 1
        for attempt in range(attempts):
            started = time.perf_counter()
            try:
                response = await self._client.get(
                    path,
                    headers={
                        "Authorization": f"Bearer {api_key}",
                        "Cache-Control": "no-store",
                    },
                )
                LOGGER.debug(
                    "model request method=GET path=%s attempt=%d status=%d duration_ms=%.1f",
                    response.request.url.path,
                    attempt + 1,
                    response.status_code,
                    (time.perf_counter() - started) * 1000,
                )
                self._raise_for_status(response.status_code)
                try:
                    return response.json()
                except (json.JSONDecodeError, ValueError):
                    raise InvalidResponseError(http_status=response.status_code) from None
            except asyncio.CancelledError:
                raise
            except MetaOnticSDKError as error:
                if error.retryable and attempt < retries:
                    LOGGER.warning(
                        "model request retry code=%s http_status=%s attempt=%d",
                        error.code,
                        error.http_status,
                        attempt + 1,
                    )
                    await self._sleep(self._retry_backoff * (attempt + 1))
                    continue
                LOGGER.warning(
                    "model request failed code=%s http_status=%s",
                    error.code,
                    error.http_status,
                )
                raise
            except httpx.TimeoutException:
                error = RequestTimeoutError()
                if attempt < retries:
                    LOGGER.warning(
                        "model request retry code=%s attempt=%d",
                        error.code,
                        attempt + 1,
                    )
                    await self._sleep(self._retry_backoff * (attempt + 1))
                    continue
                LOGGER.warning("model request failed code=%s", error.code)
                raise error from None
            except httpx.HTTPError:
                error = NetworkError()
                if attempt < retries:
                    LOGGER.warning(
                        "model request retry code=%s attempt=%d",
                        error.code,
                        attempt + 1,
                    )
                    await self._sleep(self._retry_backoff * (attempt + 1))
                    continue
                LOGGER.warning("model request failed code=%s", error.code)
                raise error from None
        raise AssertionError("unreachable")

    @staticmethod
    def _raise_for_status(status: int) -> None:
        if 300 <= status < 400:
            raise RedirectError(http_status=status)
        if status == 400:
            raise InvalidArgumentError(http_status=status)
        if status == 401:
            raise AuthenticationError(http_status=status)
        if status == 403:
            raise PermissionDeniedError(http_status=status)
        if status == 429:
            raise RateLimitError(http_status=status)
        if status in (408, 504):
            raise RequestTimeoutError(http_status=status)
        if status == 503 or status >= 500:
            raise UpstreamServiceError(http_status=status)
        if status != 200:
            raise UnexpectedStatusError(http_status=status)
