"""本地图片处理和账户作品目录。原始任务日志继续作为计费去重依据。"""

import base64
import io
import json
import shutil
import sqlite3
import time
from contextlib import closing, contextmanager

from PIL import Image, ImageOps

from .sdk.models import IMAGE_SIZES


class SizeLimit(ValueError):
    pass


def convert(data, options):
    if isinstance(data, str):
        data = base64.b64decode(data, validate=True)
        if not data or len(data) > 2 * 1024**2:
            raise ValueError
    try:
        with Image.open(io.BytesIO(data), formats=["PNG", "JPEG", "WEBP"]) as src:
            if src.width * src.height > 12_000_000 or max(src.size) > 8192 or src.is_animated:
                raise ValueError
            im = ImageOps.exif_transpose(src).convert(
                "RGBA" if src.has_transparency_data else "RGB"
            )
    except (Image.DecompressionBombError, OSError, SyntaxError) as exc:
        raise ValueError from exc
    im.info.clear()
    crop = options.get("crop")
    if crop:
        x, y, w, h = crop
        if min(x, y) < 0 or min(w, h) < 1 or x + w > im.width or y + h > im.height:
            raise ValueError
        im = im.crop((x, y, x + w, y + h))
    if options.get("width"):
        target = (options["width"], options["height"])
        if target[0] * target[1] > 12_000_000:
            raise ValueError
        im = (
            ImageOps.fit(im, target, method=Image.Resampling.LANCZOS)
            if options["fit"] == "cover"
            else ImageOps.contain(im, target, method=Image.Resampling.LANCZOS)
        )
    else:
        im.thumbnail((4096, 4096), Image.Resampling.LANCZOS)
    fmt = options.get("format", "PNG")
    if fmt == "JPEG" and im.mode == "RGBA":
        background = Image.new("RGB", im.size, "white")
        background.paste(im, mask=im.getchannel("A"))
        im = background
    cap = options.get("maxBytes") or 24 * 1024**2
    for quality in [95] if fmt == "PNG" else [95, 85, 75, 65, 55, 45, 35, 25, 15, 5]:
        stream = io.BytesIO()
        im.save(stream, format=fmt, quality=quality)
        if stream.tell() <= cap:
            return stream.getvalue(), im.width, im.height
    raise SizeLimit


def ratio_of(w, h):
    return next(
        (
            k
            for k in IMAGE_SIZES
            if abs(w / h - int(k.split(":")[0]) / int(k.split(":")[1])) < 0.003
        ),
        None,
    )


@contextmanager
def catalog(folder):
    folder.mkdir(parents=True, exist_ok=True, mode=0o700)
    with closing(sqlite3.connect(folder / "studio.sqlite", timeout=1)) as db, db:
        db.execute(
            "CREATE TABLE IF NOT EXISTS versions (id TEXT PRIMARY KEY, root TEXT, "
            "title TEXT, chosen INTEGER DEFAULT 0, expires INTEGER)"
        )
        db.execute("CREATE TABLE IF NOT EXISTS prefs (id INTEGER PRIMARY KEY, body TEXT)")
        db.execute("DELETE FROM versions WHERE expires<=?", (time.time(),))
        yield db


def expire(path):
    try:
        with closing(sqlite3.connect(path, timeout=1)) as db, db:
            db.execute("DELETE FROM versions WHERE expires<=?", (time.time(),))
    except sqlite3.Error:
        # 清理单个账户失败时不影响其他账户的定期清理。
        return


def preferences(folder, values=None):
    with catalog(folder) as db:
        if values is not None:
            db.execute("INSERT OR REPLACE INTO prefs VALUES(1,?)", (json.dumps(values),))
        row = db.execute("SELECT body FROM prefs WHERE id=1").fetchone()
        return json.loads(row[0]) if row else {}


def annotate(folder, rows, task=None, title=None, choose=False):
    if not rows:
        return
    with catalog(folder) as db:
        db.executemany(
            "INSERT OR IGNORE INTO versions(id,root,expires) VALUES(?,?,?)",
            [(r["taskId"], r["rootTaskId"], r["retainedUntil"]) for r in rows],
        )
        if title is not None:
            db.execute("UPDATE versions SET title=? WHERE id=?", (title, str(task)))
        if choose:
            db.execute(
                "UPDATE versions SET chosen=(id=?) WHERE root=?", (str(task), rows[0]["rootTaskId"])
            )
        index = {
            i: (name, bool(active))
            for i, name, active in db.execute("SELECT id,title,chosen FROM versions")
        }
        for row in rows:
            name, active = index.get(row["taskId"], (None, False))
            if name:
                row["title"] = name
            if active:
                row["selected"] = True


def metrics(folder, rows):
    durations = [r["durationMs"] for r in rows if "durationMs" in r]
    errors = {}
    for item in rows:
        reason = item.get("errorCode") or item.get("phase")
        if reason:
            errors[reason] = errors.get(reason, 0) + 1
    completed = [
        r for r in rows if r["status"] in ("succeeded", "failed") and r["stage"] != "asset"
    ]
    return {
        "successRate": round(sum(r["status"] == "succeeded" for r in completed) / len(completed), 4)
        if completed
        else None,
        "errors": errors,
        "counts": {
            s: sum(r["status"] == s for r in rows)
            for s in ("running", "failed", "unknown", "succeeded")
        },
        "bytes": sum(r.get("size", 0) for r in rows),
        "meanDurationMs": round(sum(durations) / len(durations)) if durations else None,
        "diskLow": shutil.disk_usage(folder).free < 512 * 1024**2,
    }
