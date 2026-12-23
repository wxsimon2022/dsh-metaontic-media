"""可信请求上下文与模型服务凭证解析。"""

from __future__ import annotations

import hashlib
from dataclasses import dataclass, field
from enum import StrEnum
from typing import Protocol

from pydantic import SecretStr
from starlette.datastructures import Headers
from starlette.requests import Request
from starlette.types import ASGIApp, Receive, Scope, Send

from ..sdk.errors import InvalidApiKeyFormatError
from ..sdk.security import normalize_api_key

MODEL_API_KEY_HEADER = "x-metaontic-api-key"
_STATE_KEY = "metaontic_identity"


class CredentialState(StrEnum):
    MISSING = "missing"
    PRESENT = "present"
    INVALID = "invalid"


@dataclass(frozen=True, slots=True)
class RequestIdentity:
    """单个 HTTP 请求内的不可变身份；不保存到全局变量或日志。"""

    request_id: str
    credential_state: CredentialState = CredentialState.MISSING
    credential_fingerprint: str | None = None
    _model_api_key: SecretStr | None = field(default=None, repr=False)

    @property
    def model_api_key(self) -> str | None:
        if self._model_api_key is None:
            return None
        return self._model_api_key.get_secret_value()

    @property
    def subject(self) -> str | None:
        if self.credential_fingerprint is None:
            return None
        return f"sha256:{self.credential_fingerprint}"

    def __repr__(self) -> str:
        return (
            f"RequestIdentity(request_id={self.request_id!r}, "
            f"credential_state={self.credential_state.value!r}, "
            f"subject={self.subject!r})"
        )


def build_request_identity(
    request_id: str,
    raw_api_key: str | None,
    *,
    duplicate_header: bool = False,
) -> RequestIdentity:
    """从可信请求头构造请求级身份，客户端不能声明用户 ID。"""
    if duplicate_header:
        return RequestIdentity(request_id, CredentialState.INVALID)
    if raw_api_key is None:
        return RequestIdentity(request_id)
    try:
        api_key = normalize_api_key(raw_api_key)
    except InvalidApiKeyFormatError:
        return RequestIdentity(request_id, CredentialState.INVALID)
    if not api_key:
        return RequestIdentity(request_id)
    fingerprint = hashlib.sha256(api_key.encode("utf-8")).hexdigest()
    return RequestIdentity(
        request_id=request_id,
        credential_state=CredentialState.PRESENT,
        credential_fingerprint=fingerprint,
        _model_api_key=SecretStr(api_key),
    )


class ModelCredentialMiddleware:
    """在 HTTP 鉴权之后提取每请求模型服务 API Key，不记录原始值。"""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] == "http":
            state = scope.get("state")
            if not isinstance(state, dict):
                state = {}
                scope["state"] = state
            request_id = str(state.get("request_id", "-"))
            values = Headers(scope=scope).getlist(MODEL_API_KEY_HEADER)
            identity = build_request_identity(
                request_id,
                values[0] if len(values) == 1 else None,
                duplicate_header=len(values) > 1,
            )
            state[_STATE_KEY] = identity
        await self.app(scope, receive, send)


class ModelCredentialProvider(Protocol):
    def resolve(self, request: Request | None) -> RequestIdentity: ...


class RequestStateCredentialProvider:
    """从当前 Starlette Request.state 读取请求级身份。"""

    def resolve(self, request: Request | None) -> RequestIdentity:
        if request is None:
            return RequestIdentity("-")
        state = request.state
        identity = getattr(state, _STATE_KEY, None)
        if isinstance(identity, RequestIdentity):
            return identity
        return RequestIdentity(str(getattr(state, "request_id", "-")))


def identity_from_context(context: object | None) -> RequestIdentity:
    """从 FastMCP Context 的当前请求上下文读取身份，不读取工具参数。"""
    provider = RequestStateCredentialProvider()
    if context is None:
        return provider.resolve(None)
    try:
        request_context = getattr(context, "request_context", None)
    except (AttributeError, LookupError, ValueError):
        return provider.resolve(None)
    if request_context is None:
        return provider.resolve(None)
    request = getattr(request_context, "request", None)
    return provider.resolve(request if isinstance(request, Request) else None)
