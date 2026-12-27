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

import httpx
from PIL import Image
from starlette.responses import FileResponse, Response

from . import studio
from .sdk.images import ArtifactPending, ImageAPI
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


def root_id(record):
    # 兼容首版仅记录 previewTaskId 的高清任务。
    return record.get("rootTaskId") or record.get("previewTaskId") or record["taskId"]


def info(record):
    result = {
        k: v
        for k, v in record.items()
        if k not in {"provider", "digest", "checksum", "failures", "blocked", "createdNs"}
    }
    result["rootTaskId"] = root_id(record)
    result["operation"] = record.get("operation") or (
        "upscale"
        if record["stage"] == "final"
        else ("edit" if "sourceTaskId" in record else "generate")
    )
    result["retainedUntil"] = record["createdAt"] + MAX_AGE
    result["retryable"] = record["status"] == "running" and not record.get("blocked", False)
    if result["retryable"]:
        result["retryAfterMs"] = 5000 * 2 ** record.get("failures", 0)
    return result


class ImageStore:
    def __init__(self, root: Path, api: ImageAPI):
        self.root = root
        self.api = api
        self.slots = asyncio.Semaphore(4)
        self.locks = [asyncio.Lock() for _ in range(64)]
        self.links: dict[str, tuple[float, Path, os.stat_result]] = {}
        self.workers = {}
        self.accounts = {}
        self.processing = asyncio.Semaphore(2)
        self.submit_slots = asyncio.Semaphore(4)

    def purge(self):
        # 过期保留空目录作为去重标记，迟到的请求不能再次触发费用。
        for db in self.root.glob("*/studio.sqlite"):
            studio.expire(db)
        for record in self.root.glob("*/*/task.json"):
            try:
                if time.time() - json.loads(record.read_bytes())["createdAt"] >= MAX_AGE:
                    for ext in ("jpg", "webp"):
                        (record.parent / ("image." + ext)).unlink(missing_ok=True)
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

    def history(self, key, related=None, status=None, stage=None):
        root = root_id(self.read(key, related)) if related else None
        rows = []
        for p in self.owner(key).glob("*/task.json"):
            try:
                record = self.read(key, UUID(p.parent.name))
                if root and root_id(record) != root:
                    continue
                if status and record["status"] != status:
                    continue
                if stage and record["stage"] != stage:
                    continue
                rows.append(record)
            except (ValueError, FileNotFoundError):
                continue
        rows.sort(key=lambda r: (r["createdAt"], r.get("createdNs", 0), r["taskId"]), reverse=True)
        result = [info(row) for row in rows]
        studio.annotate(self.owner(key), result)
        return result

    def stored_image(self, key, task, record):
        path = self.owner(key) / str(task) / ("image." + record.get("extension", "png"))
        if (
            record["status"] != "succeeded"
            or path.is_symlink()
            or not path.is_file()
            or path.stat().st_size != record["size"]
        ):
            raise FileNotFoundError
        data = path.read_bytes()
        if "checksum" in record and hashlib.sha256(data).hexdigest() != record["checksum"]:
            raise FileNotFoundError
        return data

    async def submit(
        self, key, request_id, prompt, ratio, preview, source_task=None, references=()
    ):
        if (
            len(references) > 4
            or len(set(references)) != len(references)
            or (references and (source_task or preview))
        ):
            raise ValueError
        if references:
            source_task = references[0]
        if preview and source_task:
            raise ValueError
        parent_id = preview or source_task
        task = uuid5(preview, "metaontic-cloud-final") if preview else request_id
        folder = self.owner(key) / str(task)
        # 重放已提交任务不再依赖原图，原图可以早于改稿过期。
        existing = self.read(key, task) if folder.exists() else None
        parent = None
        if parent_id:
            if existing:
                ratio = ratio or existing["aspectRatio"]
            else:
                parent = self.read(key, parent_id)
                if parent["status"] != "succeeded" or (preview and parent["stage"] != "preview"):
                    raise ValueError
                ratio = ratio or parent["aspectRatio"]
        if preview:
            prompt = "按参考图高清重制，严格保留构图、主体、色彩和文字。"
        inputs = [prompt, ratio, str(preview)]
        if source_task:
            inputs.append(str(source_task))
        inputs.extend(map(str, references[1:]))
        digest = hashlib.sha256(json.dumps(inputs).encode()).hexdigest()
        if existing:
            if existing["digest"] != digest:
                raise ValueError
            return info(existing)
        if ratio not in IMAGE_SIZES:
            raise ValueError
        if len(self.history(key)) >= MAX_TASKS:
            return {"status": "quota_exceeded", "retryable": False}
        # 限制并发编码高清底图，避免排队后延迟发起计费请求。
        account = self.owner(key)
        if self.submit_slots.locked() or self.accounts.get(account, 0) >= 2:
            return {"status": "busy", "retryable": False}
        async with self.submit_slots:
            reference = None
            if parent:
                images = []
                total = 0
                for uid in references or [parent_id]:
                    row = self.read(key, uid)
                    total += row.get("size", 0)
                    if total > 24 * 1024**2:
                        raise ValueError
                    source = self.stored_image(key, uid, row)
                    images.append(
                        "data:"
                        + row.get("mimeType", "image/png")
                        + ";base64,"
                        + base64.b64encode(source).decode()
                    )
                reference = images if len(images) > 1 else images[0]
            folder.parent.mkdir(parents=True, mode=0o700, exist_ok=True)
            folder.mkdir(mode=0o700)
            size = IMAGE_SIZES[ratio][int(bool(preview))]
            rec = {
                "taskId": str(task),
                "stage": "final" if preview else "preview",
                "digest": digest,
                "status": "unknown",
                "createdAt": int(time.time()),
                "createdNs": time.time_ns(),
                "model": SEEDREAM_5_5,
                "aspectRatio": ratio,
                "requestedSize": size,
            }
            if parent:
                rec["rootTaskId"] = root_id(parent)
            if source_task:
                rec["sourceTaskId"] = str(source_task)
            if references:
                rec["referenceTaskIds"] = list(map(str, references))
            if preview:
                rec["previewTaskId"] = str(preview)
            path = folder / "task.json"
            save(path, json.dumps(rec).encode())
            self.accounts[account] = self.accounts.get(account, 0) + 1
            try:
                async with asyncio.timeout(45):
                    uid = await self.api.submit(key, prompt, size, reference)
            except httpx.HTTPStatusError as exc:
                code = exc.response.status_code
                reason = {
                    400: "INVALID_INPUT",
                    401: "AUTH_FAILED",
                    402: "PAYMENT_REQUIRED",
                    403: "FORBIDDEN",
                    413: "TOO_LARGE",
                    422: "INVALID_INPUT",
                    429: "RATE_LIMITED",
                }.get(code)
                if reason:
                    rec.update(status="failed", errorCode=reason)
                else:
                    rec["errorCode"] = "UPSTREAM_UNCERTAIN"
                save(path, json.dumps(rec).encode())
                return info(rec)
            except Exception:
                rec["errorCode"] = "SUBMISSION_UNCERTAIN"
                save(path, json.dumps(rec).encode())
                return info(rec)
            finally:
                self.accounts[account] -= 1
                if not self.accounts[account]:
                    self.accounts.pop(account)
            rec.update(provider=uid, status="running")
            save(path, json.dumps(rec).encode())
            return info(rec)

    async def get(self, key, task):
        lock = self.locks[hash((self.owner(key), task)) % len(self.locks)]
        if lock.locked():
            return info(self.read(key, task))
        async with lock:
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
                        rec["checksum"] = hashlib.sha256(image).hexdigest()
            except Exception as exc:
                # 只为可恢复的只读请求提供有限退避。未知提交严禁自动重发。
                transient = isinstance(
                    exc, (TimeoutError, httpx.TransportError, ArtifactPending, ConnectionError)
                ) or (
                    isinstance(exc, httpx.HTTPStatusError)
                    and exc.response.status_code in (408, 429, 500, 502, 503, 504)
                )
                rec["failures"] = min(3, rec.get("failures", 0) + 1)
                rec["blocked"] = not transient or rec["failures"] >= 3
                rec["phase"] = "query_interrupted" if transient else "query_or_artifact_error"
                if isinstance(exc, ArtifactPending):
                    rec["phase"] = "artifact_pending"
                save(folder / "task.json", json.dumps(rec).encode())
                return info(rec)
            if status != "running" or "failures" in rec:
                for field in ("failures", "blocked", "phase"):
                    rec.pop(field, None)
                rec["status"] = status
                if status == "failed":
                    rec["errorCode"] = "GENERATION_FAILED"
                if status in {"succeeded", "failed"}:
                    rec["durationMs"] = max(0, int((time.time() - rec["createdAt"]) * 1000))
                save(folder / "task.json", json.dumps(rec).encode())
            return info(rec)

    def deliver(self, key, task):
        rec = self.read(key, task)
        path = self.owner(key) / str(task) / ("image." + rec.get("extension", "png"))
        snapshot = path.stat()
        self.stored_image(key, task, rec)
        now = time.time()
        self.links = {k: v for k, v in self.links.items() if v[0] > now}
        if len(self.links) >= 4096:
            raise ValueError
        token = secrets.token_urlsafe(32)
        expires = min(now + TTL, rec["createdAt"] + MAX_AGE)
        self.links[token] = (expires, path, snapshot)
        return {
            **info(rec),
            "filename": f"metaontic-{task}{path.suffix}",
            "mimeType": rec.get("mimeType", "image/png"),
            "url": "https://m.hadloop.com/files/" + token,
            "downloadUrl": "https://m.hadloop.com/files/" + token + "?download=1",
            "expiresAt": int(expires),
        }

    async def serve(self, request):
        link = self.links.get(request.path_params["token"])
        if not link or link[0] <= time.time():
            return Response(status_code=404)
        try:
            current = link[1].lstat()
        except OSError:
            return Response(status_code=404)
        # 图片不可变，签发后如被替换或改写立即拒绝旧链接。
        if not os.path.samestat(current, link[2]) or current.st_ctime_ns != link[2].st_ctime_ns:
            return Response(status_code=404)
        return FileResponse(
            link[1],
            media_type={".jpg": "image/jpeg", ".webp": "image/webp"}.get(
                link[1].suffix, "image/png"
            ),
            filename=f"metaontic-{link[1].parent.name}{link[1].suffix}"
            if request.query_params.get("download") == "1"
            else None,
            headers={
                "Cache-Control": "private, no-store",
                "Referrer-Policy": "no-referrer",
                "X-Content-Type-Options": "nosniff",
            },
        )

    async def local(self, key, request_id, options, source=None, encoded=None):
        fingerprint = hashlib.sha256(
            json.dumps([str(source), options, encoded], sort_keys=True).encode()
        ).hexdigest()
        folder = self.owner(key) / str(request_id)
        if self.processing.locked():
            return {"taskId": str(request_id), "status": "busy", "retryable": False}
        async with self.processing:
            if folder.exists():
                record = self.read(key, request_id)
                if record["digest"] != fingerprint:
                    raise ValueError
                return info(record)
            if source:
                parent = self.read(key, source)
                data = self.stored_image(key, source, parent)
            else:
                data = encoded
            content, w, h = await asyncio.to_thread(studio.convert, data, options)
            if folder.exists():
                record = self.read(key, request_id)
                if record["digest"] != fingerprint:
                    raise ValueError
                return info(record)
            if len(self.history(key)) >= MAX_TASKS:
                return {"status": "quota_exceeded", "retryable": False}
            fmt = options.get("format", "PNG")
            ext = {"PNG": "png", "JPEG": "jpg", "WEBP": "webp"}[fmt]
            rec = dict(
                taskId=str(request_id),
                status="succeeded",
                stage="asset",
                operation="transform" if source else "import",
                createdAt=int(time.time()),
                createdNs=time.time_ns(),
                width=w,
                height=h,
                size=len(content),
                aspectRatio=studio.ratio_of(w, h),
                extension=ext,
                mimeType="image/" + fmt.lower(),
                checksum=hashlib.sha256(content).hexdigest(),
                digest=fingerprint,
            )
            if source:
                rec.update(sourceTaskId=str(source), rootTaskId=root_id(parent))
            folder.mkdir(parents=True, mode=0o700)
            try:
                save(folder / ("image." + ext), content)
                save(folder / "task.json", json.dumps(rec).encode())
            except OSError:
                (folder / ("image." + ext)).unlink(missing_ok=True)
                folder.rmdir()
                raise
            return info(rec)

    def watch(self, key, task, row):
        # 仅经本次请求显式启用。凭证只在短时协程中使用，不落盘。
        identity = (self.owner(key), task)
        if identity in self.workers:
            return True
        if (
            not row["retryable"]
            or len(self.workers) >= 32
            or sum(a == identity[0] for a, _ in self.workers) >= 4
        ):
            return False

        async def poll():
            current = row
            try:
                async with asyncio.timeout(600):
                    while current["retryable"]:
                        await asyncio.sleep(current["retryAfterMs"] / 1000)
                        current = await self.get(key, task)
            except (TimeoutError, OSError, ValueError):
                return
            finally:
                if self.workers.get(identity) is asyncio.current_task():
                    self.workers.pop(identity, None)

        self.workers[identity] = asyncio.create_task(poll())
        return True

    async def shutdown(self):
        pending = list(self.workers.values())
        for job in pending:
            job.cancel()
        await asyncio.gather(*pending, return_exceptions=True)
        self.workers.clear()
