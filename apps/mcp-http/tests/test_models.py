"""模型目录、能力与账户可见性测试。"""

from __future__ import annotations

import pytest

from metaontic_mcp.sdk import (
    DEFAULT_MODELS,
    IMAGE_LIMITS,
    IMAGE_REGISTRY,
    IMAGE_SIZES,
    MEDIA_MODELS,
    SEEDREAM_5_5,
    InvalidResponseError,
    apply_account_visibility,
    list_local_models,
    model_categories,
    parse_visible_models,
)


def test_default_models_and_categories_match_typescript_source() -> None:
    assert SEEDREAM_5_5 == "doubao-seedream-5-5-261028"
    assert DEFAULT_MODELS == {
        "image": "doubao-seedream-5-5-261028",
        "video": "doubao-seedance-2-0-mini-260615",
        "text": "deepseek v4.1 flash",
    }
    assert MEDIA_MODELS["imageModel"] == (
        "doubao-seedream-5-0-pro-260628",
        "doubao-seedream-5-5-261028",
    )
    assert model_categories()["model"] == [
        "doubao-seedance-2-0-mini-260615",
        "doubao-seedance-2-0-fast-260128",
    ]
    assert model_categories()["textModel"][-1] == "GLM-5.3"
    assert [entry.id for entry in IMAGE_REGISTRY] == [
        "doubao-seedream-5-0-pro-260628",
        "doubao-seedream-5-5-261028",
    ]
    assert IMAGE_LIMITS == {
        "outputEdge": 4096,
        "prompt": 12000,
        "referenceBytes": 24 * 1024 * 1024,
    }


def test_local_model_list_matches_contract_and_capabilities() -> None:
    local = list_local_models()
    assert local["systemDefault"] == SEEDREAM_5_5
    assert local["userDefault"] is None
    assert "warning" not in local
    assert len(local["models"]) == 2

    newer = local["models"][1]
    assert newer["id"] == SEEDREAM_5_5
    assert newer["displayName"] == "Seedream 5.5"
    assert newer["aliases"] == ["5.5", "豆包 5.5", "Seedream"]
    assert newer["enabled"] is True
    assert newer["type"] == "image"
    assert newer["operations"] == ["generate", "edit"]
    assert newer["accountVisibility"] == "unverified"
    assert "invocationVerified" not in newer

    capabilities = newer["capabilities"]
    assert capabilities["id"] == SEEDREAM_5_5
    assert capabilities["maxOutputCount"] == 1
    assert capabilities["executionMode"] == "async"
    assert capabilities["operations"] == ["generate", "edit"]
    assert capabilities["mediaType"] == "image"
    assert capabilities["inputMediaTypes"] == ["image"]
    assert capabilities["outputMediaTypes"] == ["image"]
    assert capabilities["supportedAspectRatios"] == list(IMAGE_SIZES)
    assert capabilities["supportedResolutions"] == ["1K", "2K"]
    assert capabilities["maxReferences"] == 4
    assert capabilities["asyncTasks"] is True
    assert capabilities["textToImage"] is True
    assert capabilities["imageToImage"] is True
    assert capabilities["multiImage"] is True
    assert capabilities["maxInputImages"] == 4
    assert capabilities["maskEdit"] is None
    assert capabilities["transparentBackground"] is None
    assert len(capabilities["supportedSizes"]) == 14
    assert capabilities["supportedSizes"][0] == "1024x1024"
    assert capabilities["supportedSizes"][-1] == "1584x2816"
    assert capabilities["evidence"] == "adapter-contract"


@pytest.mark.parametrize(
    ("model_type", "operation", "expected_ids"),
    [
        ("image", None, ["doubao-seedream-5-0-pro-260628", SEEDREAM_5_5]),
        ("video", None, []),
        ("text", None, []),
        ("image", "generate", ["doubao-seedream-5-0-pro-260628", SEEDREAM_5_5]),
        ("image", "edit", ["doubao-seedream-5-0-pro-260628", SEEDREAM_5_5]),
        (None, "edit", ["doubao-seedream-5-0-pro-260628", SEEDREAM_5_5]),
    ],
)
def test_local_model_filters(
    model_type: str | None,
    operation: str | None,
    expected_ids: list[str],
) -> None:
    local = list_local_models(model_type=model_type, operation=operation)
    assert [model["id"] for model in local["models"]] == expected_ids
    assert local["systemDefault"] == SEEDREAM_5_5


def test_invalid_saved_preference_does_not_echo_unknown_model() -> None:
    local = list_local_models(user_default="retired-model")
    assert local["userDefault"] is None
    assert local["warning"] == "已保存的图片模型失效，请重新选择或重置。"
    assert "retired-model" not in str(local)


def test_account_visibility_only_maps_local_models() -> None:
    local = list_local_models()
    visible = apply_account_visibility(
        local,
        {SEEDREAM_5_5, "unknown-server-model"},
        "checked",
    )
    assert visible["availabilityStatus"] == "checked"
    by_id = {model["id"]: model for model in visible["models"]}
    assert by_id["doubao-seedream-5-0-pro-260628"]["accountVisibility"] == "not_listed"
    assert by_id[SEEDREAM_5_5]["accountVisibility"] == "visible"
    assert all(model["invocationVerified"] is False for model in visible["models"])
    assert "unknown-server-model" not in str(visible)

    unverified = apply_account_visibility(local, None, "CONFIG_MISSING")
    assert unverified["availabilityStatus"] == "CONFIG_MISSING"
    assert all(model["accountVisibility"] == "unverified" for model in unverified["models"])


def test_visible_model_parser_keeps_order_and_filters_invalid_ids() -> None:
    payload = {
        "data": [
            {"id": "model-a"},
            {"id": "model-b"},
            {"id": "model-a"},
            {"id": "sk-secret"},
            {"id": "contains-secret"},
            {"id": "bad?query"},
            {"id": "模型"},
        ]
    }
    assert parse_visible_models(payload, "secret") == ["model-a", "model-b"]
    with pytest.raises(InvalidResponseError):
        parse_visible_models({"data": [], "error": "bad"}, "secret")
