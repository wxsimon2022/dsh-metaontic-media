"""将有效图片同步到私有对象存储挂载目录，或从副本恢复缺失文件。"""

import argparse
import hashlib
import json
import re
import time
from pathlib import Path
from uuid import UUID

from metaontic_mcp.images import MAX_AGE, save


def sync(root: Path, mount: Path, restore=False):
    root = root.resolve(strict=True)
    mount = mount.resolve(strict=True)
    if mount == root or root in mount.parents or mount in root.parents or not mount.is_dir():
        raise ValueError("需要独立的私有挂载目录")
    counts = {"copied": 0, "expired": 0, "errors": 0}
    for metadata in root.glob("*/*/task.json"):
        try:
            folder = metadata.parent
            if folder.is_symlink() or folder.parent.is_symlink() or metadata.is_symlink():
                raise ValueError
            task = str(UUID(folder.name))
            owner = folder.parent.name
            rec = json.loads(metadata.read_bytes())
            ext = rec.get("extension", "png")
            if (
                not re.fullmatch("[a-f0-9]{64}", owner)
                or rec["taskId"] != task
                or ext not in {"png", "jpg", "webp"}
            ):
                raise ValueError
            if rec["status"] != "succeeded" or not rec.get("checksum"):
                continue
            path = folder / ("image." + ext)
            # 独立命名空间，远端不写入提示词、密钥、标题或任务日志。
            obj = mount / "media-v1" / owner / (task + "." + ext)
            if obj.resolve() != obj or path.is_symlink():
                raise ValueError
            if time.time() >= rec["createdAt"] + MAX_AGE:
                if not restore and obj.exists():
                    obj.unlink()
                    counts["expired"] += 1
                continue
            src, dest = (obj, path) if restore else (path, obj)
            if dest.exists():
                continue
            if not 0 < src.stat().st_size == rec["size"] <= 24 * 1024**2:
                raise ValueError
            data = src.read_bytes()
            if hashlib.sha256(data).hexdigest() != rec["checksum"]:
                raise ValueError
            dest.parent.mkdir(parents=True, mode=0o700, exist_ok=True)
            save(dest, data)
            counts["copied"] += 1
        except (KeyError, TypeError, ValueError, OSError):
            counts["errors"] += 1
    return counts


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mount", type=Path)
    parser.add_argument("--restore", action="store_true", help="仅恢复缺失的图片，不覆盖已有文件")
    args = parser.parse_args()
    if not args.mount.is_mount():
        parser.error("请先挂载支持原子重命名的专用私有存储")
    result = sync(Path("cloud-images"), args.mount, args.restore)
    print(json.dumps(result))
    raise SystemExit(int(bool(result["errors"])))
