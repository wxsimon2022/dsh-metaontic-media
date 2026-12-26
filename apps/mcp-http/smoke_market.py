"""在已部署的服务执行只读检查。密钥从终端读取，不接收命令行参数。"""

import asyncio
import getpass
import sys

import httpx
from mcp import ClientSession
from mcp.client.streamable_http import streamable_http_client

URL = "https://m.hadloop.com/mcp"


async def main():
    if not sys.stdin.isatty():
        raise RuntimeError("需要交互终端")
    key = getpass.getpass("MetaOntic API Key: ")
    if not key:
        raise ValueError("empty")
    async with httpx.AsyncClient(trust_env=False, timeout=30, follow_redirects=False) as client:
        if (await client.get(URL)).status_code != 401:
            raise RuntimeError("unauthenticated")
        client.headers["Authorization"] = "Bearer " + key
        async with streamable_http_client(URL, http_client=client) as (read, write, _):
            async with ClientSession(read, write) as session:
                await session.initialize()
                tools = {t.name for t in (await session.list_tools()).tools}
                required = {
                    "system_ping",
                    "media_connection_test",
                    "media_model_list",
                    "image_task_submit",
                    "image_task_get",
                    "media_history_list",
                    "media_deliver",
                }
                if tools != required:
                    raise RuntimeError("tools")
                for name in ("system_ping", "media_connection_test", "media_history_list"):
                    result = await session.call_tool(name, {})
                    if result.isError or (
                        name == "media_connection_test"
                        and not result.structuredContent["data"]["success"]
                    ):
                        raise RuntimeError(name)
    print("已通过远程授权、工具清单和只读调用检查；未验证付费生成。")


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except Exception:
        sys.exit("验收失败，请检查服务与密钥。")
