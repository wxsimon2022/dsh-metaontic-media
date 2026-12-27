"""在已部署的服务执行只读检查。密钥从终端读取，不接收命令行参数。"""

import argparse
import asyncio
import getpass
import os
import ssl
import sys

import httpx
from mcp import ClientSession
from mcp.client.streamable_http import streamable_http_client

URL = "https://m.hadloop.com/mcp"


class PreflightError(Exception):
    """仅显示预定义提示，不回显响应内容和请求凭证。"""


async def check_public(client: httpx.AsyncClient):
    ready = await client.get("https://m.hadloop.com/readyz")
    if ready.status_code != 200:
        raise PreflightError("服务未就绪，请检查 /readyz 和反向代理。")
    state = ready.json()
    if state.get("auth_mode") == "bearer":
        raise PreflightError(
            "当前为 bearer 基础模式，仅有三个工具。市场包需要 model-key；"
            "确认旧客户端已迁移后使用 ./deploy.sh --market，重打 ZIP 无效。"
        )
    if (
        state.get("auth_mode") != "model-key"
        or state.get("status") != "ready"
        or state.get("path") != "/mcp"
        or state.get("transport") != "streamable-http"
    ):
        raise PreflightError("服务未处于可用的市场模式，请核对 /readyz 的模式、路径和传输。")
    if (await client.get(URL)).status_code != 401:
        raise PreflightError("匿名访问 /mcp 未返回 401，请检查鉴权和反向代理。")
    guide = await client.get("https://m.hadloop.com/guide")
    if guide.status_code != 200 or "metaontic-cloud" not in guide.text:
        raise PreflightError("接入指南不可用，请检查 /guide。")


def validate_market_tools(tools):
    for name, fields in {
        "image_task_submit": {"referenceTaskIds", "sourceTaskId", "sourceConfirmed"},
        "image_task_get": {"background"},
        "media_history_list": {"keyword", "relatedTaskId", "startDate", "endDate", "includeStats"},
        "image_transform": {"maxBytes", "format", "crop"},
    }.items():
        if not fields.issubset(tools.get(name, {})):
            raise RuntimeError(name)


async def main(public_only=False):
    async with httpx.AsyncClient(
        timeout=15,
        follow_redirects=False,
        trust_env=False,
        verify=ssl.create_default_context(),
        proxy=os.getenv("https_proxy") or os.getenv("HTTPS_PROXY"),
    ) as public:
        await check_public(public)
    print("市场模式、匿名拒绝和指南检查通过。未验证用户凭证或生成权限。")
    if public_only:
        return
    if not sys.stdin.isatty():
        raise RuntimeError("需要交互终端")
    key = getpass.getpass("MetaOntic API Key: ")
    if not key:
        raise ValueError("empty")
    async with httpx.AsyncClient(trust_env=False, timeout=30, follow_redirects=False) as client:
        client.headers["Authorization"] = "Bearer " + key
        async with streamable_http_client(URL, http_client=client) as (read, write, _):
            async with ClientSession(read, write) as session:
                await session.initialize()
                tools = {
                    t.name: t.inputSchema.get("properties", {})
                    for t in (await session.list_tools()).tools
                }
                required = {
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
                if set(tools) != required:
                    raise RuntimeError("tools")
                validate_market_tools(tools)
                models = await session.call_tool("media_model_list", {"operation": "edit"})
                if (
                    models.isError
                    or models.structuredContent["data"]["models"][0]["capabilities"][
                        "maxReferences"
                    ]
                    != 4
                ):
                    raise RuntimeError("image capabilities")
                for name in ("system_ping", "media_connection_test", "media_history_list"):
                    result = await session.call_tool(name, {})
                    if result.isError or (
                        name == "media_connection_test"
                        and not result.structuredContent["data"]["success"]
                    ):
                        raise RuntimeError(name)
    print("已通过远程授权、工具清单和只读调用检查；未验证付费生成。")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--public", action="store_true", help="仅检查公网配置，无需密钥")
    args = parser.parse_args()
    try:
        asyncio.run(main(args.public))
    except PreflightError as error:
        sys.exit(str(error))
    except httpx.HTTPError:
        sys.exit("公网请求失败，请检查网络、域名和证书。")
    except Exception:
        sys.exit("验收失败，请检查服务与密钥。")
