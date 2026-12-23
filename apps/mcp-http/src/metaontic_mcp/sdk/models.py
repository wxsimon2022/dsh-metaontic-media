"""模型目录、能力描述与账户可见性解析。"""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Any, Final

from .errors import InvalidResponseError

DEFAULT_MODEL_BASE_URL: Final = "https://ai.bileego.com/v1"
SEEDREAM_5_5: Final = "doubao-seedream-5-5-261028"

IMAGE_SIZES: Final[dict[str, tuple[str, ...]]] = {
    "1:1": ("1024x1024", "2048x2048"),
    "4:3": ("1152x864", "2368x1776"),
    "3:2": ("1248x832", "2496x1664"),
    "16:9": ("1424x800", "2816x1584"),
    "3:4": ("864x1152", "1776x2368"),
    "2:3": ("832x1248", "1664x2496"),
    "9:16": ("800x1424", "1584x2816"),
}
NATIVE_ASPECT_RATIOS: Final[tuple[str, ...]] = tuple(IMAGE_SIZES)
NATIVE_RESOLUTIONS: Final[tuple[str, ...]] = ("1K", "2K")
SUPPORTED_SIZES: Final[tuple[str, ...]] = tuple(
    size for sizes in IMAGE_SIZES.values() for size in sizes
)

IMAGE_LIMITS: Final[dict[str, int]] = {
    "outputEdge": 4096,
    "prompt": 12000,
    "referenceBytes": 24 * 1024 * 1024,
}

MEDIA_MODELS: Final[dict[str, tuple[str, ...]]] = {
    "model": ("doubao-seedance-2-0-mini-260615", "doubao-seedance-2-0-fast-260128"),
    "imageModel": ("doubao-seedream-5-0-pro-260628", SEEDREAM_5_5),
    "textModel": (
        "deepseek v4.1 flash",
        "deepseekv4pro",
        "GLM5.3flash",
        "GLMv5.2",
        "GLM-5.3",
    ),
}

DEFAULT_MODELS: Final[dict[str, str]] = {
    "image": SEEDREAM_5_5,
    "video": MEDIA_MODELS["model"][0],
    "text": MEDIA_MODELS["textModel"][0],
}

_MODEL_ID_RE = re.compile(r"^[A-Za-z0-9_ .:/-]{1,128}$")


@dataclass(frozen=True, slots=True)
class ImageCapabilities:
    id: str

    def to_dict(self) -> dict[str, Any]:
        return {
            "maxOutputCount": 1,
            "executionMode": "async",
            "operations": ["generate", "edit"],
            "mediaType": "image",
            "inputMediaTypes": ["image"],
            "outputMediaTypes": ["image"],
            "supportedAspectRatios": list(NATIVE_ASPECT_RATIOS),
            "supportedResolutions": list(NATIVE_RESOLUTIONS),
            "maxReferences": 4,
            "asyncTasks": True,
            "id": self.id,
            "textToImage": True,
            "imageToImage": True,
            "multiImage": True,
            "maxInputImages": 4,
            "maskEdit": None,
            "transparentBackground": None,
            "supportedSizes": list(SUPPORTED_SIZES),
            "evidence": "adapter-contract",
        }


@dataclass(frozen=True, slots=True)
class ImageModelDefinition:
    id: str
    display_name: str
    aliases: tuple[str, ...]
    enabled: bool
    capabilities: ImageCapabilities

    @property
    def type(self) -> str:
        return "image"

    @property
    def operations(self) -> tuple[str, ...]:
        return ("generate", "edit")

    def to_dict(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "displayName": self.display_name,
            "aliases": list(self.aliases),
            "enabled": self.enabled,
            "type": self.type,
            "operations": list(self.operations),
            "capabilities": self.capabilities.to_dict(),
        }


IMAGE_REGISTRY: Final[tuple[ImageModelDefinition, ...]] = (
    ImageModelDefinition(
        id="doubao-seedream-5-0-pro-260628",
        display_name="Seedream 5.0 Pro",
        aliases=("5.0 Pro", "5.0", "Seedream 5.0", "豆包 5.0 Pro", "Seedream"),
        enabled=True,
        capabilities=ImageCapabilities(id="doubao-seedream-5-0-pro-260628"),
    ),
    ImageModelDefinition(
        id=SEEDREAM_5_5,
        display_name="Seedream 5.5",
        aliases=("5.5", "豆包 5.5", "Seedream"),
        enabled=True,
        capabilities=ImageCapabilities(id=SEEDREAM_5_5),
    ),
)


def model_categories() -> dict[str, list[str]]:
    """返回与 TypeScript mediaModels 对齐的模型分类。"""
    return {name: list(ids) for name, ids in MEDIA_MODELS.items()}


def list_local_models(
    model_type: str | None = None,
    operation: str | None = None,
    *,
    user_default: str | None = None,
    warning: str | None = None,
) -> dict[str, Any]:
    """离线列出本地模型目录，不发起任何模型服务请求。"""
    valid_user_default = next(
        (entry.id for entry in IMAGE_REGISTRY if entry.enabled and entry.id == user_default),
        None,
    )
    if user_default is not None and valid_user_default is None and warning is None:
        warning = "已保存的图片模型失效，请重新选择或重置。"
    result: dict[str, Any] = {
        "systemDefault": DEFAULT_MODELS["image"],
        "userDefault": valid_user_default,
    }
    if warning:
        result["warning"] = warning
    models: list[dict[str, Any]] = []
    for entry in IMAGE_REGISTRY:
        if model_type and entry.type != model_type:
            continue
        if operation and operation not in entry.operations:
            continue
        item = entry.to_dict()
        item["accountVisibility"] = "unverified"
        models.append(item)
    result["models"] = models
    return result


def apply_account_visibility(
    local: dict[str, Any],
    visible_ids: set[str] | None,
    availability_status: str,
) -> dict[str, Any]:
    """仅按本地目录映射账户可见性，不回显服务端未知模型 ID。"""
    result = dict(local)
    models: list[dict[str, Any]] = []
    for model in local["models"]:
        item = dict(model)
        if visible_ids is None:
            item["accountVisibility"] = "unverified"
        elif item["id"] in visible_ids:
            item["accountVisibility"] = "visible"
        else:
            item["accountVisibility"] = "not_listed"
        item["invocationVerified"] = False
        models.append(item)
    result["models"] = models
    result["availabilityStatus"] = availability_status
    return result


def parse_visible_models(payload: Any, api_key: str) -> list[str]:
    """解析 GET /models 响应，过滤非法 ID 并保持首次出现顺序。"""
    if not isinstance(payload, dict):
        raise InvalidResponseError(http_status=200)
    if "error" in payload or not isinstance(payload.get("data"), list):
        raise InvalidResponseError(http_status=200)
    models: list[str] = []
    seen: set[str] = set()
    for row in payload["data"]:
        if not isinstance(row, dict):
            continue
        model_id = row.get("id")
        if not isinstance(model_id, str):
            continue
        if not _MODEL_ID_RE.fullmatch(model_id):
            continue
        if api_key and api_key in model_id:
            continue
        if model_id.lower().startswith("sk-"):
            continue
        if model_id in seen:
            continue
        seen.add(model_id)
        models.append(model_id)
    return models
