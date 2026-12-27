"""独立市场包和真实 HTTP 服务，所有模型调用使用本机模拟。"""

import asyncio
import base64
import io
import json
import runpy
from pathlib import Path
from uuid import UUID, uuid4
from zipfile import ZipFile

import httpx
import pytest
from conftest import _start_running_server
from mcp import ClientSession
from mcp.client.streamable_http import streamable_http_client
from PIL import Image
from starlette.requests import Request

from metaontic_mcp.images import ImageStore, render
from metaontic_mcp.sdk.images import ImageAPI, download

KEY = "mock-user-key-123"


def test_connector(tmp_path):
    pack = runpy.run_path(str(Path(__file__).parents[1] / "package_connector.py"))
    path = pack["build"](tmp_path)
    assert pack["build"](tmp_path) == path
    with ZipFile(path) as z:
        assert len(z.namelist()) == 4
        assert b"Bearer ${METAONTIC_API_KEY}" in z.read("mcp.json")
        assert b"stdio" not in z.read("mcp.json")
    path.write_bytes(b"sealed")
    with pytest.raises(ValueError):
        pack["build"](tmp_path)


async def test_single_key(tmp_path_factory, mock_model_server):
    mock_model_server.set_responder(
        lambda token: (200, {"data": [{"id": "model"}]}) if token == "Bearer " + KEY else (401, {})
    )
    with _start_running_server(
        tmp_path_factory,
        {"MCP_AUTH_MODE": "model-key", "MCP_MODEL_BASE_URL": mock_model_server.base_url},
    ) as service:
        async with httpx.AsyncClient(
            headers={"Authorization": "Bearer " + KEY}, trust_env=False
        ) as client:
            for headers in ({"Authorization": "Bearer invalid"}, {"X-MetaOntic-API-Key": "other"}):
                assert (await client.post(service.mcp_url, headers=headers)).status_code == 401
            assert (await client.get(service.base_url + "/files/no-such-file")).status_code == 404
            async with streamable_http_client(service.mcp_url, http_client=client) as (
                read,
                write,
                _,
            ):
                async with ClientSession(read, write) as session:
                    await session.initialize()
                    assert {t.name for t in (await session.list_tools()).tools} == {
                        "system_ping",
                        "media_connection_test",
                        "media_model_list",
                        "image_task_submit",
                        "image_task_get",
                        "media_history_list",
                        "media_deliver",
                        "image_preview_batch",
                        "image_import",
                        "image_transform",
                        "media_version",
                        "media_preferences",
                    }
                    catalog = await session.call_tool("media_model_list", {"type": "image"})
                    [model] = catalog.structuredContent["data"]["models"]
                    assert model["id"] == "doubao-seedream-5-5-261028"
                    assert model["operations"] == ["generate", "edit"]
                    assert model["capabilities"]["imageToImage"]
                    assert model["capabilities"]["maxReferences"] == 4
                    edits = await session.call_tool("media_model_list", {"operation": "edit"})
                    assert edits.structuredContent["data"]["models"] == [model]
                    result = await session.call_tool("media_history_list", {})
                    assert result.structuredContent["data"]["total"] == 0
                    schema = {
                        t.name: t.inputSchema.get("properties", {})
                        for t in (await session.list_tools()).tools
                    }
                    validate = runpy.run_path(str(Path(__file__).parents[1] / "smoke_market.py"))[
                        "validate_market_tools"
                    ]
                    validate(schema)
                    with pytest.raises(RuntimeError):
                        validate(schema | {"image_task_get": {}})
                    uploaded = await session.call_tool(
                        "image_import",
                        {
                            "confirmed": True,
                            "base64Data": base64.b64encode(png(80)).decode(),
                            "requestId": str(uuid4()),
                        },
                    )
                    ref = uploaded.structuredContent["data"]["taskId"]
                    processed = await session.call_tool(
                        "image_transform",
                        {
                            "sourceTaskId": ref,
                            "requestId": str(uuid4()),
                            "format": "WEBP",
                            "width": 40,
                            "height": 40,
                            "maxBytes": 100000,
                        },
                    )
                    product = processed.structuredContent["data"]
                    delivery = await session.call_tool(
                        "media_deliver", {"taskId": product["taskId"]}
                    )
                    url = httpx.URL(delivery.structuredContent["data"]["downloadUrl"])
                    async with httpx.AsyncClient(trust_env=False) as anonymous:
                        response = await anonymous.get(service.base_url + url.raw_path.decode())
                    assert response.headers["content-type"] == "image/webp"
                    assert len(response.content) == product["size"] <= 100000
                    assert Image.open(io.BytesIO(response.content)).size == (40, 40)
                    for args in (
                        {
                            "stage": "preview",
                            "confirmed": True,
                            "requestId": str(uuid4()),
                            "prompt": "改色",
                            "aspectRatio": "1:1",
                            "sourceConfirmed": True,
                        },
                        {"stage": "final", "confirmed": True, "previewTaskId": str(uuid4())},
                        {"stage": "preview", "confirmed": False},
                        {"confirmed": True, "stage": "preview", "apiKey": "bypass"},
                    ):
                        assert (await session.call_tool("image_task_submit", args)).isError
        assert KEY not in service.log_file.read_text()


def png(edge):
    stream = io.BytesIO()
    Image.new("RGB", (edge, edge)).save(stream, "PNG")
    return stream.getvalue()


async def test_preview_final_and_recovery(tmp_path, monkeypatch):
    calls = []

    def model(req):
        assert req.headers["authorization"] == "Bearer " + KEY
        if req.method == "POST":
            assert req.url.path == "/v1/tasks/doubao"
            calls.append(json.loads(req.content))
            return httpx.Response(200, json={"task_id": "private-" + str(len(calls))})
        if req.url.path.endswith("/artifacts"):
            return httpx.Response(
                200, json={"artifacts": [{"type": "image", "content_url": "https://example.org/a"}]}
            )
        return httpx.Response(200, json={"status": "completed"})

    monkeypatch.setattr("metaontic_mcp.sdk.images.download", lambda url: png(1024 * len(calls)))
    api = ImageAPI("https://example.org/v1", httpx.MockTransport(model))
    store = ImageStore(tmp_path, api)
    task = uuid4()
    args = (KEY, task, "private prompt", "1:1", None)
    await asyncio.gather(store.submit(*args), store.submit(*args))
    store = ImageStore(tmp_path, api)
    with pytest.raises(ValueError):
        await store.submit(KEY, task, "different", "1:1", None)
    with pytest.raises(FileNotFoundError):
        await store.get("other", task)
    assert store.history("other") == []
    assert (await store.get(KEY, task))["width"] == 768
    with pytest.raises(FileNotFoundError):
        store.deliver("other", task)
    link = store.deliver(KEY, task)
    token = link["url"].split("/")[-1]
    req = Request({"type": "http", "query_string": b"", "path_params": {"token": token}})
    assert (await store.serve(req)).status_code == 200
    store.links[token] = (0, *store.links[token][1:])
    assert (await store.serve(req)).status_code == 404
    assert store.deliver(KEY, task)["url"] != link["url"]
    final = await store.submit(KEY, None, None, None, task)
    assert await store.submit(KEY, None, None, None, task) == final
    assert (await store.get(KEY, UUID(final["taskId"])))["width"] == 2048
    assert len(calls) == 2 and calls[1]["image"][0].startswith("data:image/png;base64,")
    assert len(store.history(KEY)) == 2
    assert "private" not in json.dumps(store.history(KEY))
    for path in tmp_path.rglob("task.json"):
        assert KEY not in path.read_text() and "private prompt" not in path.read_text()


async def test_submit_timeout(tmp_path):
    def timeout(req):
        raise httpx.ReadTimeout("lost")

    api = ImageAPI("https://example.org/v1", httpx.MockTransport(timeout))
    args = (KEY, uuid4(), "poster", "1:1", None)
    first = await ImageStore(tmp_path, api).submit(*args)
    assert first["status"] == "unknown" and not first["retryable"]
    assert await ImageStore(tmp_path, None).submit(*args) == first


def test_unsafe_download_and_bad_size():
    for url in [
        "http://localhost",
        "https://127.0.0.1/a",
        "https://user@host",
        "https://169.254.169.254/",
    ]:
        with pytest.raises(ValueError):
            download(url)
    with pytest.raises(ValueError):
        render(png(10), "1024x1024", True)


async def test_expired_task_cannot_rebill(tmp_path):
    store = ImageStore(tmp_path, None)
    task = uuid4()
    folder = store.owner(KEY) / str(task)
    folder.mkdir(parents=True)
    (folder / "task.json").write_text('{"createdAt":0}')
    (folder / "image.png").write_bytes(b"expired")
    store.purge()
    assert not list(folder.iterdir())
    assert store.history(KEY) == []
    with pytest.raises(FileNotFoundError):
        await store.submit(KEY, task, "poster", "1:1", None)


async def test_account_checks_and_failed_artifact(tmp_path):
    def model(req):
        if req.method == "POST":
            return httpx.Response(200, json={"id": "task"})
        return httpx.Response(200, json={"status": "completed", "artifacts": []})

    store = ImageStore(tmp_path, ImageAPI("https://example.org/v1", httpx.MockTransport(model)))
    task = uuid4()
    await store.submit(KEY, task, "poster", "1:1", None)
    result = await store.get(KEY, task)
    assert result["phase"] == "artifact_pending" and result["retryAfterMs"] == 10000
    assert (await store.get(KEY, task))["retryAfterMs"] == 20000
    result = await store.get(KEY, task)
    assert result["phase"] == "artifact_pending" and not result["retryable"]
    with pytest.raises(FileNotFoundError):
        store.deliver(KEY, task)
    with pytest.raises(ValueError):
        await store.submit(KEY, None, None, None, task)


def test_guide_examples_match_connector():
    import re

    from metaontic_mcp.tools.images import History, Submit, Task

    root = Path(__file__).parents[1]
    guide = (root / "guide.html").read_text()
    assert "https://m.hadloop.com/mcp" in guide
    auth, models, preview, lookup, final, history, edit, related = re.findall(
        r"<pre>(.*?)</pre>", guide, re.S
    )
    assert auth == "Authorization: Bearer ${METAONTIC_API_KEY}"
    assert json.loads(models)["type"] == "image"
    request = Submit.model_validate_json(preview)
    target = Task.model_validate_json(lookup)
    hd = Submit.model_validate_json(final)
    assert request.requestId == target.taskId == hd.previewTaskId
    assert (
        request.confirmed
        and hd.confirmed
        and hd.compositionConfirmed
        and hd.highResolutionConfirmed
    )
    assert History.model_validate_json(history).page == 1
    revision = Submit.model_validate_json(edit)
    assert revision.sourceConfirmed and revision.confirmed and revision.requestId != target.taskId
    assert (
        revision.sourceTaskId == target.taskId == History.model_validate_json(related).relatedTaskId
    )


@pytest.mark.parametrize(
    ("mode", "anonymous", "guide", "error"),
    [
        ("bearer", 401, "metaontic-cloud", "bearer"),
        ("none", 401, "metaontic-cloud", "市场模式"),
        ("model-key", 200, "metaontic-cloud", "401"),
        ("model-key", 401, "missing", "指南"),
        ("model-key", 401, "metaontic-cloud", None),
    ],
)
async def test_public_preflight(mode, anonymous, guide, error):
    smoke = runpy.run_path(str(Path(__file__).parents[1] / "smoke_market.py"))

    def respond(req):
        assert req.method == "GET" and "authorization" not in req.headers
        if req.url.path == "/readyz":
            return httpx.Response(
                200,
                json={
                    "auth_mode": mode,
                    "status": "ready",
                    "path": "/mcp",
                    "transport": "streamable-http",
                },
            )
        if req.url.path == "/mcp":
            return httpx.Response(anonymous)
        assert req.url.path == "/guide"
        return httpx.Response(200, text=guide)

    async with httpx.AsyncClient(transport=httpx.MockTransport(respond)) as client:
        if error:
            with pytest.raises(smoke["PreflightError"], match=error):
                await smoke["check_public"](client)
        else:
            await smoke["check_public"](client)


def test_market_deployment_flags_reject_mismatch_before_ssh(tmp_path):
    import shutil
    import subprocess

    (tmp_path / "dirname").symlink_to(shutil.which("dirname"))
    script = Path(__file__).parents[1] / "deploy.sh"
    for env, message in [
        ({"MCP_AUTH_MODE": "bearer"}, "冲突"),
        ({"DOMAIN": "invalid.example", "MCP_AUTH_MODE": "preserve"}, "固定使用"),
    ]:
        result = subprocess.run(
            [shutil.which("bash"), str(script), "--market"],
            capture_output=True,
            text=True,
            env={"PATH": str(tmp_path), **env},
            check=False,
        )
        assert result.returncode == 1 and message in result.stderr
