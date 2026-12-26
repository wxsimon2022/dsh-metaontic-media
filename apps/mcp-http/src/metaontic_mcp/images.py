"""单进程图片任务。先持久化占位再发起计费请求，状态不明绝不重发。"""

import asyncio
import base64
import hashlib
import io
import json
import os
import secrets
import time
from pathlib import Path
from uuid import UUID, uuid4, uuid5

from PIL import Image
from starlette.responses import FileResponse, Response

from .sdk.images import ImageAPI
from .sdk.models import IMAGE_SIZES, SEEDREAM_5_5

TTL = 600
MAX_TASKS = 200
MAX_AGE = 7 * 86400


def save(path: Path, data: bytes):
    tmp = path.with_name(uuid4().hex + ".tmp")
    try:
        with tmp.open("xb") as f:
            f.write(data)
            f.flush()
            os.fsync(f.fileno())
        tmp.replace(path)
    finally:
        tmp.unlink(missing_ok=True)


def render(data: bytes, size: str, preview: bool) -> tuple[bytes, int, int]:
    with Image.open(io.BytesIO(data), formats=["PNG", "JPEG", "WEBP"]) as im:
        if im.size != tuple(map(int, size.split("x"))) or im.is_animated:
            raise ValueError("unexpected dimensions")
        if preview:
            im.thumbnail((768, 768), Image.Resampling.LANCZOS)
        cleaned = im.convert("RGBA" if im.has_transparency_data else "RGB")
        cleaned.info.clear()
        output = io.BytesIO()
        cleaned.save(output, format="PNG")
        return output.getvalue(), cleaned.width, cleaned.height


def info(record):
    result = {k: v for k, v in record.items() if k not in {"provider", "digest"}}
    result["retryable"] = record["status"] == "running"
    if result["retryable"]:
        result["retryAfterMs"] = 5000
    return result


class ImageStore:
    def __init__(self, root: Path, api: ImageAPI):
        self.root = root
        self.api = api
        self.slots = asyncio.Semaphore(4)
        self.locks = [asyncio.Lock() for _ in range(64)]
        self.links: dict[str, tuple[float, Path]] = {}

    def purge(self):
        # 过期保留空目录作为去重标记，迟到的请求不能再次触发费用。
        for record in self.root.glob("*/*/task.json"):
            try:
                if time.time() - json.loads(record.read_bytes())["createdAt"] >= MAX_AGE:
                    (record.parent / "image.png").unlink(missing_ok=True)
                    record.unlink(missing_ok=True)
            except (OSError, ValueError, KeyError):
                continue

    async def maintenance(self):
        while True:
            await asyncio.to_thread(self.purge)
            await asyncio.sleep(3600)

    def owner(self, key):
        return self.root / hashlib.sha256(key.encode()).hexdigest()

    def read(self, key, task):
        rec = json.loads((self.owner(key) / str(task) / "task.json").read_bytes())
        if time.time() - rec["createdAt"] >= MAX_AGE:
            raise FileNotFoundError
        return rec

    def history(self, key):
        rows = []
        for p in self.owner(key).glob("*/task.json"):
            try:
                rows.append(info(self.read(key, UUID(p.parent.name))))
            except (ValueError, FileNotFoundError):
                continue
        return sorted(rows, key=lambda r: r["createdAt"], reverse=True)

    async def submit(self, key, request_id, prompt, ratio, preview):
        reference = None
        if preview:
            parent = self.read(key, preview)
            if parent["stage"] != "preview" or parent["status"] != "succeeded":
                raise ValueError
            task = uuid5(preview, "metaontic-cloud-final")
            ratio = parent["aspectRatio"]
            prompt = "按参考图高清重制，严格保留构图、主体、色彩和文字。"
            source = (self.owner(key) / str(preview) / "image.png").read_bytes()
            reference = "data:image/png;base64," + base64.b64encode(source).decode()
        else:
            task = request_id
        folder = self.owner(key) / str(task)
        digest = hashlib.sha256(json.dumps([prompt, ratio, str(preview)]).encode()).hexdigest()
        if folder.exists():
            record = self.read(key, task)
            if record["digest"] != digest:
                raise ValueError
            return info(record)
        if len(self.history(key)) >= MAX_TASKS:
            return {"status": "quota_exceeded", "retryable": False}
        folder.parent.mkdir(parents=True, mode=0o700, exist_ok=True)
        folder.mkdir(mode=0o700)
        size = IMAGE_SIZES[ratio][int(bool(preview))]
        rec = {
            "taskId": str(task),
            "stage": "final" if preview else "preview",
            "digest": digest,
            "status": "unknown",
            "createdAt": int(time.time()),
            "model": SEEDREAM_5_5,
            "aspectRatio": ratio,
            "requestedSize": size,
        }
        if preview:
            rec["previewTaskId"] = str(preview)
        path = folder / "task.json"
        save(path, json.dumps(rec).encode())
        try:
            async with asyncio.timeout(45):
                uid = await self.api.submit(key, prompt, size, reference)
        except Exception:
            return info(rec)
        rec.update(provider=uid, status="running")
        save(path, json.dumps(rec).encode())
        return info(rec)

    async def get(self, key, task):
        async with self.locks[task.int % len(self.locks)]:
            rec = self.read(key, task)
            if rec["status"] != "running":
                return info(rec)
            folder = self.owner(key) / str(task)
            try:
                async with asyncio.timeout(45), self.slots:
                    status, data = await self.api.query(key, rec["provider"])
                    if status == "succeeded":
                        image, w, h = await asyncio.to_thread(
                            render, data, rec["requestedSize"], rec["stage"] == "preview"
                        )
                        save(folder / "image.png", image)
                        rec.update(width=w, height=h, size=len(image))
            except Exception:
                return {**info(rec), "phase": "query_or_artifact_error", "retryable": False}
            if status != "running":
                rec["status"] = status
                save(folder / "task.json", json.dumps(rec).encode())
            return info(rec)

    def deliver(self, key, task):
        rec = self.read(key, task)
        path = self.owner(key) / str(task) / "image.png"
        if rec["status"] != "succeeded" or path.stat().st_size != rec["size"]:
            raise FileNotFoundError
        now = time.time()
        self.links = {k: v for k, v in self.links.items() if v[0] > now}
        if len(self.links) >= 4096:
            raise ValueError
        token = secrets.token_urlsafe(32)
        expires = min(now + TTL, rec["createdAt"] + MAX_AGE)
        self.links[token] = (expires, path)
        return {
            **info(rec),
            "url": "https://m.hadloop.com/files/" + token,
            "expiresAt": int(expires),
        }

    async def serve(self, request):
        link = self.links.get(request.path_params["token"])
        if not link or link[0] <= time.time() or not link[1].is_file():
            return Response(status_code=404)
        return FileResponse(
            link[1],
            media_type="image/png",
            headers={
                "Cache-Control": "private, no-store",
                "Referrer-Policy": "no-referrer",
                "X-Content-Type-Options": "nosniff",
            },
        )
