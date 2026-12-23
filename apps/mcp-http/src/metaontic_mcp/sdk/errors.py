"""MetaOntic AI SDK 错误分类与连接状态。"""

from __future__ import annotations

from typing import Final, Literal, NotRequired, Required, TypedDict

ConnectionStatus = Literal[
    "SUCCESS",
    "CONFIG_MISSING",
    "INVALID_API_KEY",
    "PERMISSION_DENIED",
    "RATE_LIMITED",
    "NETWORK_ERROR",
    "TIMEOUT",
    "SERVICE_UNAVAILABLE",
    "INVALID_RESPONSE",
]

CONNECTION_STATUSES: Final[tuple[ConnectionStatus, ...]] = (
    "SUCCESS",
    "CONFIG_MISSING",
    "INVALID_API_KEY",
    "PERMISSION_DENIED",
    "RATE_LIMITED",
    "NETWORK_ERROR",
    "TIMEOUT",
    "SERVICE_UNAVAILABLE",
    "INVALID_RESPONSE",
)

CONFIG_MISSING_MESSAGE: Final = (
    "请配置 METAONTIC_API_KEY 环境变量，并在 https://ai.bileego.com/sign-up?aff=SuxW 获取 API Key。"
)


class ConnectionTestResult(TypedDict):
    """与 TypeScript ConnectionTestResult 对齐的结构化结果。"""

    success: Required[bool]
    code: Required[ConnectionStatus]
    message: Required[str]
    httpStatus: NotRequired[int]
    models: NotRequired[list[str]]


class MetaOnticSDKError(Exception):
    """SDK 基础异常，错误消息不包含 API Key 或原始响应体。"""

    code: str
    message: str
    http_status: int | None
    retryable: bool
    connection_status: ConnectionStatus

    def __init__(
        self,
        *,
        code: str,
        message: str,
        http_status: int | None = None,
        retryable: bool = False,
        connection_status: ConnectionStatus = "INVALID_RESPONSE",
    ) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.http_status = http_status
        self.retryable = retryable
        self.connection_status = connection_status


class ConfigMissingError(MetaOnticSDKError):
    def __init__(self) -> None:
        super().__init__(
            code="CONFIG_MISSING",
            message=CONFIG_MISSING_MESSAGE,
            connection_status="CONFIG_MISSING",
        )


class InvalidApiKeyFormatError(MetaOnticSDKError):
    def __init__(self) -> None:
        super().__init__(
            code="INVALID_API_KEY",
            message="API Key 格式无效",
            connection_status="INVALID_API_KEY",
        )


class AuthenticationError(MetaOnticSDKError):
    def __init__(self, *, http_status: int | None = None) -> None:
        super().__init__(
            code="INVALID_API_KEY",
            message="API Key 无效",
            http_status=http_status,
            connection_status="INVALID_API_KEY",
        )


class PermissionDeniedError(MetaOnticSDKError):
    def __init__(self, *, http_status: int | None = None) -> None:
        super().__init__(
            code="PERMISSION_DENIED",
            message="账户权限不足",
            http_status=http_status,
            connection_status="PERMISSION_DENIED",
        )


class RateLimitError(MetaOnticSDKError):
    def __init__(self, *, http_status: int | None = None) -> None:
        super().__init__(
            code="RATE_LIMITED",
            message="请求频率受限",
            http_status=http_status,
            retryable=True,
            connection_status="RATE_LIMITED",
        )


class UpstreamServiceError(MetaOnticSDKError):
    def __init__(self, *, http_status: int | None = None) -> None:
        super().__init__(
            code="SERVICE_UNAVAILABLE",
            message="模型服务暂不可用",
            http_status=http_status,
            retryable=True,
            connection_status="SERVICE_UNAVAILABLE",
        )


class NetworkError(MetaOnticSDKError):
    def __init__(self) -> None:
        super().__init__(
            code="NETWORK_ERROR",
            message="网络连接失败",
            retryable=True,
            connection_status="NETWORK_ERROR",
        )


class RequestTimeoutError(MetaOnticSDKError):
    def __init__(self, *, http_status: int | None = None) -> None:
        super().__init__(
            code="TIMEOUT",
            message="服务请求超时",
            http_status=http_status,
            retryable=True,
            connection_status="TIMEOUT",
        )


class InvalidResponseError(MetaOnticSDKError):
    def __init__(
        self,
        message: str = "模型服务响应格式无效",
        *,
        http_status: int | None = None,
    ) -> None:
        super().__init__(
            code="INVALID_RESPONSE",
            message=message,
            http_status=http_status,
            connection_status="INVALID_RESPONSE",
        )


class RedirectError(InvalidResponseError):
    def __init__(self, *, http_status: int | None = None) -> None:
        super().__init__("服务返回重定向", http_status=http_status)


class UnexpectedStatusError(InvalidResponseError):
    def __init__(self, *, http_status: int | None = None) -> None:
        super().__init__("模型服务返回异常状态", http_status=http_status)


class InvalidArgumentError(MetaOnticSDKError):
    def __init__(
        self,
        message: str = "请求参数错误",
        *,
        http_status: int | None = None,
    ) -> None:
        super().__init__(
            code="INVALID_ARGUMENT",
            message=message,
            http_status=http_status,
            connection_status="INVALID_RESPONSE",
        )


class ClientClosedError(MetaOnticSDKError):
    def __init__(self) -> None:
        super().__init__(
            code="CLIENT_CLOSED",
            message="模型服务客户端已关闭",
            connection_status="SERVICE_UNAVAILABLE",
        )
