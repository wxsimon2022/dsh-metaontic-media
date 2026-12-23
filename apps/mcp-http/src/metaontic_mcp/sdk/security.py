"""API Key 格式校验与敏感信息脱敏。"""

from __future__ import annotations

import re

from .errors import InvalidApiKeyFormatError

MAX_API_KEY_LENGTH = 4096
_SECRET_PATTERN = re.compile(
    r"(?i)(bearer\s+|(?:x-metaontic-api-key|api[_-]?key|access[_-]?token|token|authorization)"
    r"[\"']?\s*[:=]\s*[\"']?)[^\r\n]+"
)


def normalize_api_key(value: str | None) -> str:
    """按 TypeScript normalizeApiKey 规则规范化 API Key，不泄露原值。"""
    if value is None:
        return ""
    if not isinstance(value, str):
        raise InvalidApiKeyFormatError()
    if "\r" in value or "\n" in value:
        raise InvalidApiKeyFormatError()
    trimmed = value.strip()
    if len(trimmed) > MAX_API_KEY_LENGTH:
        raise InvalidApiKeyFormatError()
    if any(ord(character) < 33 or ord(character) > 126 for character in trimmed):
        raise InvalidApiKeyFormatError()
    return trimmed


def sanitize_message(message: str, secret: str | None = None) -> str:
    """移除已知密钥及常见凭证字段值。"""
    text = message.replace(secret, "[已隐藏]") if secret else message
    return _SECRET_PATTERN.sub(r"\1[已隐藏]", text)
