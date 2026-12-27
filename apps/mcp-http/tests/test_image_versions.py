"""云端图片版本、原任务恢复与文件交付。"""

import base64
import json
import time
from types import SimpleNamespace
from unittest.mock import AsyncMock
from uuid import UUID, uuid4

import pytest
from mcp.server.fastmcp import FastMCP
from starlette.requests import Request
from test_market import KEY, png

from metaontic_mcp.context.identity import build_request_identity
from metaontic_mcp.images import ImageStore
from metaontic_mcp.tools.images import register_images


async def test_edit_and_trace(tmp_path):
    api = AsyncMock()
    api.submit.return_value = "private"
    api.query.return_value = ("succeeded", png(1024))
    store = ImageStore(tmp_path, api)
    original, revision = uuid4(), uuid4()
    await store.submit(KEY, original, "a", "1:1", None)
    await store.get(KEY, original)
    path = store.owner(KEY) / str(original) / "image.png"
    source = path.read_bytes()

    mcp = FastMCP()
    register_images(mcp, store)
    request = Request(
        {"type": "http", "state": {"metaontic_identity": build_request_identity("-", KEY)}}
    )
    ctx = SimpleNamespace(request_context=SimpleNamespace(request=request))
    submit = mcp._tool_manager.get_tool("image_task_submit")
    args = dict(
        requestId=str(revision),
        stage="preview",
        confirmed=True,
        prompt="b",
        sourceTaskId=str(original),
    )
    denied = await submit.run(args, context=ctx)
    assert denied.structuredContent["error"]["code"] == "INVALID_ARGUMENT"
    api.submit.assert_awaited_once()
    args["sourceConfirmed"] = True
    result = (await submit.run(args, context=ctx)).structuredContent["data"]
    assert result["operation"] == "edit" and result["aspectRatio"] == "1:1"
    assert result["sourceTaskId"] == result["rootTaskId"] == str(original)
    assert (
        api.submit.await_args.args[-1]
        == "data:image/png;base64," + base64.b64encode(source).decode()
    )
    store = ImageStore(tmp_path, api)
    assert await store.submit(KEY, revision, "b", None, None, original) == result
    with pytest.raises(ValueError):
        await store.submit(KEY, revision, "b", None, None, uuid4())
    with pytest.raises(FileNotFoundError):
        await store.submit("other", uuid4(), "b", None, None, original)
    with pytest.raises(FileNotFoundError):
        store.history("other", revision)
    assert api.submit.await_count == 2
    await store.get(KEY, revision)
    hd = await store.submit(KEY, None, None, None, revision)
    assert hd["operation"] == "upscale" and hd["previewTaskId"] == str(revision)
    api.query.return_value = ("succeeded", png(2048))
    await store.get(KEY, UUID(hd["taskId"]))
    await store.submit(KEY, uuid4(), "branch", "3:4", None, original)
    await store.submit(KEY, uuid4(), "unrelated", "1:1", None)
    rows = store.history(KEY, revision)
    assert len(rows) == 4 and all(r["rootTaskId"] == str(original) for r in rows)
    assert path.read_bytes() == source
    history = mcp._tool_manager.get_tool("media_history_list")
    selected = await history.run(
        dict(relatedTaskId=str(original), stage="final", status="succeeded"), context=ctx
    )
    assert selected.structuredContent["data"]["items"] == store.history(
        KEY, revision, "succeeded", "final"
    )
    assert selected.structuredContent["data"]["total"] == 1
    assert len(store.history(KEY, revision, "running")) == 1


async def test_resume_after_interruptions(tmp_path):
    api = AsyncMock()
    api.submit.return_value = "same-task"
    api.query.side_effect = [
        TimeoutError(),
        TimeoutError(),
        TimeoutError(),
        ("running", None),
        ("succeeded", png(1024)),
    ]
    task = uuid4()
    await ImageStore(tmp_path, api).submit(KEY, task, "a", "1:1", None)
    for delay in (10000, 20000, None, 5000):
        store = ImageStore(tmp_path, api)
        row = await store.get(KEY, task)
        assert row["retryable"] == (delay is not None)
        assert row.get("retryAfterMs") == delay
        assert store.history(KEY, status="running") == [row]
    assert (await store.get(KEY, task))["status"] == "succeeded"
    api.submit.assert_awaited_once()
    assert all(c.args == (KEY, "same-task") for c in api.query.await_args_list)


async def test_download_and_integrity(tmp_path):
    api = AsyncMock()
    api.submit.return_value = "private"
    api.query.return_value = ("succeeded", png(1024))
    store = ImageStore(tmp_path, api)
    task = uuid4()
    await store.submit(KEY, task, "a", "1:1", None)
    await store.get(KEY, task)
    link = store.deliver(KEY, task)
    assert link["downloadUrl"] == link["url"] + "?download=1"
    token = link["url"].split("/")[-1]
    response = await store.serve(
        Request({"type": "http", "path_params": {"token": token}, "query_string": b"download=1"})
    )
    assert "attachment" in response.headers["content-disposition"]
    path = store.owner(KEY) / str(task) / "image.png"
    replacement = path.with_suffix(".tmp")
    replacement.write_bytes(bytes(path.stat().st_size))
    replacement.replace(path)
    req = Request({"type": "http", "path_params": {"token": token}, "query_string": b""})
    assert (await store.serve(req)).status_code == 404
    with pytest.raises(FileNotFoundError):
        store.deliver(KEY, task)
    with pytest.raises(FileNotFoundError):
        await store.submit(KEY, uuid4(), "b", None, None, task)
    api.submit.assert_awaited_once()


async def test_legacy_final(tmp_path):
    store = ImageStore(tmp_path, None)
    task, preview = uuid4(), uuid4()
    folder = store.owner(KEY) / str(task)
    folder.mkdir(parents=True)
    record = dict(
        createdAt=int(time.time()),
        stage="final",
        taskId=str(task),
        previewTaskId=str(preview),
        status="succeeded",
    )
    (folder / "task.json").write_text(json.dumps(record))
    assert store.history(KEY, task)[0]["rootTaskId"] == str(preview)


async def test_busy_only_blocks_new_submissions(tmp_path):
    api = AsyncMock()
    api.submit.return_value = "private"
    store = ImageStore(tmp_path, api)
    args = (KEY, uuid4(), "a", "1:1", None)
    original = await store.submit(*args)
    while not store.submit_slots.locked():
        await store.submit_slots.acquire()
    assert await store.submit(*args) == original
    assert (await store.submit(KEY, uuid4(), "b", "1:1", None))["status"] == "busy"
    api.submit.assert_awaited_once()
