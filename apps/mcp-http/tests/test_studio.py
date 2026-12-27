"""使用与 MCP 相同的工具入口，禁止访问真实模型。"""

import asyncio
import base64
import io
import json
from types import SimpleNamespace
from unittest.mock import AsyncMock
from uuid import uuid4

import httpx
import pytest
from mcp.server.fastmcp import FastMCP
from PIL import Image
from starlette.requests import Request
from test_market import KEY, png

from metaontic_mcp.context.identity import build_request_identity
from metaontic_mcp.images import ImageStore
from metaontic_mcp.sdk.images import ImageAPI
from metaontic_mcp.tools.images import register_images


@pytest.fixture
def studio(tmp_path):
    api = AsyncMock()
    api.submit.return_value = "provider"
    store = ImageStore(tmp_path, api)
    mcp = FastMCP()
    register_images(mcp, store)

    async def call(name, key=KEY, error=None, **args):
        request = Request(
            {"type": "http", "state": {"metaontic_identity": build_request_identity("-", key)}}
        )
        ctx = SimpleNamespace(request_context=SimpleNamespace(request=request))
        res = await mcp._tool_manager.get_tool(name).run(args, context=ctx)
        if error:
            assert res.structuredContent["error"]["code"] == error
            return
        assert not res.isError, res.structuredContent
        return res.structuredContent["data"]

    return store, call


async def upload(call):
    data = base64.b64encode(png(120)).decode()
    args = dict(requestId=str(uuid4()), base64Data=data, confirmed=True)
    row = await call("image_import", **args)
    assert row == await call("image_import", **args)
    assert row["operation"] == "import"
    return row["taskId"]


async def test_media_tools(studio):
    store, call = studio
    original = await upload(call)
    params = dict(
        sourceTaskId=original,
        requestId=str(uuid4()),
        width=60,
        height=30,
        fit="cover",
        crop=[0, 0, 90, 90],
        format="JPEG",
        maxBytes=100000,
    )
    out = await call("image_transform", **params)
    assert (out["width"], out["height"]) == (60, 30)
    raw = store.stored_image(KEY, out["taskId"], store.read(KEY, out["taskId"]))
    assert Image.open(io.BytesIO(raw)).format == "JPEG" and len(raw) == out["size"] <= 100000
    assert (await call("media_deliver", taskId=out["taskId"]))["mimeType"] == "image/jpeg"
    await call(
        "image_transform",
        error="SIZE_LIMIT",
        **(params | {"requestId": str(uuid4()), "maxBytes": 2}),
    )
    await call("image_transform", key="another-user-secret", error="UNAVAILABLE", **params)
    await call("media_version", taskId=out["taskId"], select=True)
    pair = await call(
        "media_version",
        taskId=original,
        select=True,
        title="民勤羊肉封面",
        compareTaskId=out["taskId"],
    )
    assert len(pair["items"]) == 2 and pair["items"][0]["selected"]
    assert not pair["items"][1].get("selected")
    history = await call(
        "media_history_list", keyword="羊肉", startDate="2000-01-01", includeStats=True
    )
    assert history["total"] == 1 and history["stats"]["counts"]["succeeded"] == 1
    assert (await call("media_history_list", endDate="2000-01-01"))["total"] == 0
    assert (await call("media_history_list", key="another-user-secret"))["total"] == 0
    store.api.submit.assert_not_called()


async def test_multi(studio):
    store, call = studio
    refs = [await upload(call) for _ in range(4)]
    args = dict(
        stage="preview",
        requestId=str(uuid4()),
        prompt="edit",
        confirmed=True,
        referenceTaskIds=refs,
    )
    await call("image_task_submit", error="INVALID_ARGUMENT", **args)
    args["sourceConfirmed"] = True
    for bad in [refs * 2, refs[:1] * 2]:
        await call(
            "image_task_submit", error="INVALID_ARGUMENT", **(args | {"referenceTaskIds": bad})
        )
    await call("image_task_submit", error="UNAVAILABLE", key="other-user-secret", **args)
    row = await call("image_task_submit", **args)
    assert row["referenceTaskIds"] == refs
    assert len(store.api.submit.await_args.args[-1]) == 4
    await call(
        "image_task_submit", error="INVALID_ARGUMENT", **(args | {"referenceTaskIds": refs[::-1]})
    )
    store.api.submit.assert_awaited_once()


async def test_batch_and_preferences(studio):
    store, call = studio
    await call("media_preferences", action="set", style="摄影", resolution="2K")
    assert (await call("media_preferences"))["style"] == "摄影"
    assert await call("media_preferences", key="another-user-secret") == {}
    assert await call("media_preferences", action="clear") == {}
    variants = [
        dict(prompt="a", aspectRatio=ratio, requestId=str(uuid4()))
        for ratio in ("1:1", "3:4", "4:3", "9:16")
    ]
    await call("image_preview_batch", variants=variants, confirmed=False, error="INVALID_ARGUMENT")
    await call(
        "image_preview_batch", variants=variants[:1] * 2, confirmed=True, error="INVALID_ARGUMENT"
    )
    store.api.submit.assert_not_called()
    for _ in range(2):
        rows = (await call("image_preview_batch", variants=variants, confirmed=True))["items"]
        assert [r["taskId"] for r in rows] == [v["requestId"] for v in variants]
    assert store.api.submit.await_count == 4


@pytest.mark.parametrize(
    ("code", "reason"),
    [
        (400, "INVALID_INPUT"),
        (403, "FORBIDDEN"),
        (429, "RATE_LIMITED"),
        (503, "UPSTREAM_UNCERTAIN"),
    ],
)
async def test_submit_errors(tmp_path, code, reason):
    calls = []

    def handler(req):
        calls.append(req)
        return httpx.Response(code, text="sensitive")

    store = ImageStore(tmp_path, ImageAPI("https://example.org", httpx.MockTransport(handler)))
    args = KEY, uuid4(), "a", "1:1", None
    row = await store.submit(*args)
    assert row["status"] == ("unknown" if code == 503 else "failed")
    assert row["errorCode"] == reason and "sensitive" not in json.dumps(row)
    assert await store.submit(*args) == row and len(calls) == 1


async def test_background(studio):
    store, call = studio
    task = uuid4()
    await store.submit(KEY, task, "a", "1:1", None)
    store.api.query.side_effect = [("running", None), ("succeeded", png(1024))]
    row = await call("image_task_get", taskId=str(task), background=True)
    assert row["backgroundActive"]
    assert store.watch(KEY, task, row) and len(store.workers) == 1
    await asyncio.wait_for(asyncio.gather(*store.workers.values()), 10)
    assert store.read(KEY, task)["status"] == "succeeded"
    assert not store.workers
    store.api.submit.assert_awaited_once()


async def test_reject_upload(studio):
    store, call = studio
    for data in ["bad!", "https://example.org", "dGVzdA=="]:
        await call(
            "image_import",
            base64Data=data,
            confirmed=True,
            requestId=str(uuid4()),
            error="INVALID_ARGUMENT",
        )
    assert store.history(KEY) == []


async def test_per_account_limit(studio):
    store, call = studio
    gate = asyncio.Event()

    async def submit(*args):
        await gate.wait()
        return "task"

    store.api.submit.side_effect = submit
    jobs = [asyncio.create_task(store.submit(KEY, uuid4(), "a", "1:1", None)) for _ in range(2)]
    await asyncio.sleep(0)
    assert (await store.submit(KEY, uuid4(), "a", "1:1", None))["status"] == "busy"
    gate.set()
    await asyncio.gather(*jobs)
    assert not store.accounts


async def test_object_sync(studio, tmp_path):
    import runpy
    from pathlib import Path

    store, call = studio
    mount = tmp_path.parent / (tmp_path.name + "-objects")
    mount.mkdir()
    sync = runpy.run_path(str(Path(__file__).parents[1] / "object_sync.py"))["sync"]
    ref = await upload(call)
    file = store.owner(KEY) / ref / "image.png"
    data = file.read_bytes()
    assert sync(tmp_path, mount)["copied"] == 1
    file.unlink()
    assert sync(tmp_path, mount, True)["copied"] == 1
    assert file.read_bytes() == data
    file.unlink()
    next(mount.rglob("*.png")).write_bytes(bytes(len(data)))
    assert sync(tmp_path, mount, True)["errors"] == 1
    assert not file.exists()


@pytest.mark.parametrize("waiting", [404, 200])
async def test_artifact_late_delivery(tmp_path, monkeypatch, waiting):
    calls = []

    def handler(req):
        if req.method == "POST":
            calls.append(json.loads(req.content))
            return httpx.Response(200, json={"id": "provider"})
        if req.url.path.endswith("/artifacts"):
            if not hasattr(handler, "pending"):
                handler.pending = True
                return httpx.Response(waiting, json={"artifacts": [{"type": "image"}]})
            return httpx.Response(
                200,
                json={"artifacts": [{"type": "image", "content_url": "https://example.org/image"}]},
            )
        return httpx.Response(200, json={"status": "completed"})

    monkeypatch.setattr("metaontic_mcp.sdk.images.download", lambda url: png(1024))
    api = ImageAPI("https://example.org", httpx.MockTransport(handler))
    store = ImageStore(tmp_path, api)
    refs = [uuid4(), uuid4()]
    for i, uid in enumerate(refs):
        await store.local(KEY, uid, {}, encoded=base64.b64encode(png(30 + i)).decode())
    task = uuid4()
    await store.submit(KEY, task, "merge", "1:1", None, references=refs)
    assert (await store.get(KEY, task))["phase"] == "artifact_pending"
    row = await ImageStore(tmp_path, api).get(KEY, task)
    assert row["status"] == "succeeded" and "phase" not in row
    assert len(calls) == 1 and len(calls[0]["image"]) == 2


async def test_stop_background(studio):
    store, call = studio
    task = uuid4()
    row = await store.submit(KEY, task, "a", "1:1", None)
    assert store.watch(KEY, task, row)
    await store.shutdown()
    assert not store.workers
    assert store.read(KEY, task)["status"] == "running"
    store.api.query.assert_not_awaited()


async def test_stop_via_tool(studio):
    store, call = studio
    task = uuid4()
    row = await store.submit(KEY, task, "a", "1:1", None)
    assert store.watch(KEY, task, row)
    await call(
        "image_task_get",
        taskId=str(task),
        key="other-user-secret",
        stopBackground=True,
        error="UNAVAILABLE",
    )
    assert store.workers
    stopped = await call("image_task_get", taskId=str(task), stopBackground=True)
    assert not stopped["backgroundActive"] and not store.workers
    assert stopped["status"] == "running"
    store.api.query.assert_not_awaited()
