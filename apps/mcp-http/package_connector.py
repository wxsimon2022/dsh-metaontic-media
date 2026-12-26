"""构建独立候选包，固定文件白名单，禁止覆盖不同内容的同版本包。"""

import hashlib
import io
import json
import re
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parent
SOURCE = "metaontic-cloud"
FILES = ("connector-meta.json", "mcp.json", "token-schema.json", "icon.svg")


def build(destination: Path) -> Path:
    files = {name: (ROOT / "connector" / name).read_bytes() for name in FILES}
    meta, config, form = [json.loads(files[name]) for name in FILES[:3]]
    version = meta["version"]
    if (
        not re.fullmatch(r"\d+\.\d+\.\d+", version)
        or meta["source"] != SOURCE
        or meta["auth_mode"] != "token"
        or meta["type"] != "mcp"
    ):
        raise ValueError("连接器标识或版本错误")
    for lang in ("zh", "en"):
        if (
            not 20 <= len(meta["description_" + lang]) <= 100
            or not 2 <= len(meta["examples_" + lang]) <= 5
        ):
            raise ValueError("检查描述和示例长度")
    if form.get("docUrl") != "https://m.hadloop.com/guide" or not form.get("docLabel"):
        raise ValueError("缺少接入指南")
    [field] = form["fields"]
    if (
        field["type"] != "password"
        or field["required"] is not True
        or field["key"] != "METAONTIC_API_KEY"
        or "default" in field
    ):
        raise ValueError("凭证表单错误")
    if config != {
        "mcpServers": {
            SOURCE: {
                "type": "streamableHttp",
                "url": "https://m.hadloop.com/mcp",
                "headers": {"Authorization": "Bearer ${METAONTIC_API_KEY}"},
                "timeout": 60000,
            }
        }
    }:
        raise ValueError("远程配置不匹配")
    stream = io.BytesIO()
    with ZipFile(stream, "w") as archive:
        for name, data in files.items():
            archive.writestr(ZipInfo(name), data, compress_type=ZIP_DEFLATED)
    with ZipFile(stream) as archive:
        if archive.testzip() or {name: archive.read(name) for name in archive.namelist()} != files:
            raise ValueError("ZIP 内容不一致")
    path = destination / version / "workbuddy" / "connector" / SOURCE / f"{SOURCE}-{version}.zip"
    path.parent.mkdir(parents=True, exist_ok=True)
    content = stream.getvalue()
    try:
        with path.open("xb") as f:
            f.write(content)
    except FileExistsError:
        if path.read_bytes() != content:
            raise ValueError("同版本已存在其他内容，请升级连接器版本") from None
    print(path, "sha512", hashlib.sha512(content).hexdigest())
    return path


if __name__ == "__main__":
    build(ROOT.parents[1] / "releases")
    print(
        "仅生成候选包，未检查线上服务。提审前运行 uv run --locked python smoke_market.py --public"
    )
