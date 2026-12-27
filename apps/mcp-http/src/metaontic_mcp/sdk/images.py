"""仅请求固定模型端点。下载渠道产物时锁定公网地址，不转发模型凭证。"""

import asyncio
import http.client
import ipaddress
import json
import socket
import urllib.parse

import httpx

from .models import SEEDREAM_5_5

MAX_BYTES = 24 * 1024 * 1024


class ArtifactPending(Exception):
    """渠道已完成，产物仍在同步。"""


def download(url: str) -> bytes:
    parsed = urllib.parse.urlsplit(url)
    host = parsed.hostname
    if (
        not host
        or parsed.scheme != "https"
        or parsed.port not in (None, 443)
        or parsed.username is not None
        or len(url) > 8192
        or "\\" in url
    ):
        raise ValueError("invalid artifact")
    ip = ipaddress.IPv4Address(socket.gethostbyname(host))
    if not ip.is_global or ip.is_multicast or str(ip) == "168.63.129.16":
        raise ValueError("invalid address")
    conn = http.client.HTTPSConnection(host, timeout=15)
    # 只建立一次 TCP 连接，证书及 SNI 仍按原域名核验。
    conn._create_connection = lambda *_args, **_kwargs: socket.create_connection((str(ip), 443), 15)
    try:
        target = urllib.parse.urlunsplit(("", "", parsed.path or "/", parsed.query, ""))
        conn.request("GET", target, headers={"Connection": "close"})
        res = conn.getresponse()
        if res.status in {404, 408, 429, 500, 502, 503, 504}:
            raise ArtifactPending
        if res.status != 200 or (res.length and res.length > MAX_BYTES):
            raise ValueError("invalid response")
        data = res.read(MAX_BYTES + 1)
        if not data or len(data) > MAX_BYTES:
            raise ValueError("invalid length")
        return data
    finally:
        conn.close()


class ImageAPI:
    def __init__(self, base_url: str, transport=None):
        self.base = base_url.rstrip("/") + "/"
        self.transport = transport

    async def request(self, key: str, path: str, body=None) -> dict:
        async with httpx.AsyncClient(
            base_url=self.base,
            timeout=30,
            follow_redirects=False,
            trust_env=False,
            transport=self.transport,
        ) as http:
            async with http.stream(
                "POST" if body else "GET",
                path,
                json=body,
                headers={"Authorization": "Bearer " + key},
            ) as res:
                res.raise_for_status()
                buf = bytearray()
                async for chunk in res.aiter_bytes():
                    buf.extend(chunk)
                    if len(buf) > 1024 * 1024:
                        raise ValueError("invalid size")
                payload = json.loads(buf)
                if not isinstance(payload, dict) or payload.get("error"):
                    raise ValueError("invalid response")
                return payload

    async def submit(self, key, prompt, size, reference):
        body = {
            "model": SEEDREAM_5_5,
            "prompt": prompt,
            "size": size,
            "n": 1,
            "response_format": "url",
            "watermark": False,
        }
        if reference:
            body["image"] = reference if isinstance(reference, list) else [reference]
        data = await self.request(key, "tasks/doubao", body)
        uid = data.get("task_id") or data.get("id")
        if (
            not isinstance(uid, str)
            or not uid.strip()
            or uid in {".", ".."}
            or len(uid) > 512
            or key in uid
        ):
            raise ValueError("invalid task")
        return uid

    async def query(self, key, uid):
        path = "tasks/" + urllib.parse.quote(uid, safe="")
        status = str((await self.request(key, path)).get("status", "")).lower()
        if status in {"failed", "failure", "error", "cancelled", "canceled", "expired"}:
            return "failed", None
        if status in {
            "queued",
            "pending",
            "running",
            "processing",
            "submitted",
            "created",
            "in_progress",
        }:
            return "running", None
        if status not in {"succeeded", "success", "completed", "complete", "done", "finished"}:
            raise ValueError("unknown status")
        try:
            items = (await self.request(key, path + "/artifacts")).get("artifacts")
        except httpx.HTTPStatusError as exc:
            if exc.response.status_code == 404:
                raise ArtifactPending from exc
            raise
        if not isinstance(items, list):
            raise ValueError("invalid artifacts")
        for item in items:
            if not isinstance(item, dict):
                raise ValueError("invalid artifact")
            url = item.get("content_url")
            if "image" in str(item.get("type")).lower() and isinstance(url, str) and url:
                return "succeeded", await asyncio.to_thread(download, url)
        raise ArtifactPending
