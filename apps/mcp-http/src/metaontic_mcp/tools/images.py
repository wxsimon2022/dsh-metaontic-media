"""独立市场连接器。只允许按当前请求所属账户取件。"""

import asyncio
from datetime import UTC, date, datetime
from typing import Annotated, Literal
from uuid import UUID

from mcp.server.fastmcp.utilities.func_metadata import ArgModelBase
from mcp.types import ToolAnnotations
from pydantic import ConfigDict, Field, StrictBool

from .. import studio
from ..context import identity_from_context
from ..images import ImageStore, info
from ._strict import register_strict_tool, tool_failure, tool_success


class Args(ArgModelBase):
    model_config = ConfigDict(extra="forbid")


class Submit(Args):
    stage: Literal["preview", "final"]
    confirmed: StrictBool
    requestId: UUID | None = None
    prompt: str | None = Field(None, min_length=1, max_length=12000)
    aspectRatio: Literal["1:1", "4:3", "3:2", "16:9", "3:4", "2:3", "9:16"] | None = None
    sourceTaskId: UUID | None = None
    referenceTaskIds: list[UUID] | None = Field(None, min_length=1, max_length=4)
    sourceConfirmed: StrictBool = False
    previewTaskId: UUID | None = None
    compositionConfirmed: StrictBool = False
    highResolutionConfirmed: StrictBool = False


class Task(Args):
    taskId: UUID


class Lookup(Task):
    background: StrictBool = False
    stopBackground: StrictBool = False


class ImportImage(Args):
    requestId: UUID
    base64Data: str = Field(min_length=4, max_length=2796204)
    confirmed: StrictBool


class Transform(Args):
    requestId: UUID
    sourceTaskId: UUID
    crop: (
        tuple[
            Annotated[int, Field(strict=True, ge=0)],
            Annotated[int, Field(strict=True, ge=0)],
            Annotated[int, Field(strict=True, gt=0)],
            Annotated[int, Field(strict=True, gt=0)],
        ]
        | None
    ) = None
    width: int | None = Field(None, strict=True, ge=1, le=4096)
    height: int | None = Field(None, strict=True, ge=1, le=4096)
    fit: Literal["cover", "contain"] = "contain"
    format: Literal["JPEG", "PNG", "WEBP"] = "PNG"
    maxBytes: int | None = Field(None, strict=True, ge=1, le=24 * 1024**2)


class Version(Task):
    title: str | None = Field(None, min_length=1, max_length=80)
    select: StrictBool = False
    compareTaskId: UUID | None = None


class Preferences(Args):
    action: Literal["get", "set", "clear"] = "get"
    style: str | None = Field(None, min_length=1, max_length=80)
    aspectRatio: Literal["1:1", "4:3", "3:2", "16:9", "3:4", "2:3", "9:16"] | None = None
    resolution: Literal["1K", "2K"] | None = None


class Variant(Args):
    requestId: UUID
    prompt: str = Field(min_length=1, max_length=12000)
    aspectRatio: Literal["1:1", "4:3", "3:2", "16:9", "3:4", "2:3", "9:16"]


class Batch(Args):
    confirmed: StrictBool
    variants: list[Variant] = Field(min_length=2, max_length=4)


class History(Args):
    keyword: str | None = Field(None, min_length=1, max_length=80)
    startDate: date | None = None
    endDate: date | None = None
    includeStats: StrictBool = False
    relatedTaskId: UUID | None = None
    status: Literal["running", "failed", "unknown", "succeeded"] | None = None
    stage: Literal["preview", "final", "asset"] | None = None
    page: int = Field(1, ge=1, le=200, strict=True)
    pageSize: int = Field(10, ge=1, le=50, strict=True)


def register_images(mcp, store: ImageStore):
    async def submit(
        key,
        stage,
        confirmed,
        requestId,
        prompt,
        aspectRatio,
        sourceTaskId,
        referenceTaskIds,
        sourceConfirmed,
        previewTaskId,
        compositionConfirmed,
        highResolutionConfirmed,
    ):
        if not confirmed:
            raise ValueError
        if stage == "preview":
            if (
                not requestId
                or not prompt
                or not prompt.strip()
                or (not aspectRatio and not (sourceTaskId or referenceTaskIds))
                or bool(sourceTaskId or referenceTaskIds) != sourceConfirmed
                or (sourceTaskId and referenceTaskIds)
                or previewTaskId
                or compositionConfirmed
                or highResolutionConfirmed
            ):
                raise ValueError
        elif (
            not (previewTaskId and compositionConfirmed and highResolutionConfirmed)
            or sourceTaskId
            or sourceConfirmed
            or referenceTaskIds
            or requestId
            or prompt
            or aspectRatio
        ):
            raise ValueError
        return await store.submit(
            key, requestId, prompt, aspectRatio, previewTaskId, sourceTaskId, referenceTaskIds or ()
        )

    async def get(key, taskId, background, stopBackground):
        if stopBackground:
            if background:
                raise ValueError
            worker = store.workers.pop((store.owner(key), taskId), None)
            if worker:
                worker.cancel()
                await asyncio.gather(worker, return_exceptions=True)
            return {**info(store.read(key, taskId)), "backgroundActive": False}
        if (store.owner(key), taskId) in store.workers:
            return {**info(store.read(key, taskId)), "backgroundActive": True}
        row = await store.get(key, taskId)
        if background:
            row["backgroundActive"] = store.watch(key, taskId, row)
        return row

    async def upload(key, requestId, base64Data, confirmed):
        if not confirmed:
            raise ValueError
        return await store.local(key, requestId, {}, encoded=base64Data)

    async def transform(key, requestId, sourceTaskId, **options):
        if bool(options["width"]) != bool(options["height"]):
            raise ValueError
        return await store.local(key, requestId, options, source=sourceTaskId)

    async def version(key, taskId, title, select, compareTaskId):
        row = info(store.read(key, taskId))
        rows = [row]
        if title is not None and (not title.strip() or key in title):
            raise ValueError
        if compareTaskId:
            other = info(store.read(key, compareTaskId))
            if other["rootTaskId"] != row["rootTaskId"]:
                raise ValueError
            rows.append(other)
        if select or compareTaskId:
            for entry in rows:
                uid = UUID(entry["taskId"])
                store.stored_image(key, uid, store.read(key, uid))
        studio.annotate(store.owner(key), rows, taskId, title, select)
        if compareTaskId:
            return {"items": [store.deliver(key, UUID(r["taskId"])) | r for r in rows]}
        return row

    async def prefs(key, action, **values):
        values = {k: v for k, v in values.items() if v is not None}
        if (action == "set") != bool(values) or key in values.get("style", ""):
            raise ValueError
        folder = store.owner(key)
        if action == "set":
            values = studio.preferences(folder) | values
        return studio.preferences(folder, None if action == "get" else values)

    async def batch(key, confirmed, variants):
        items = [Variant.model_validate(v) for v in variants]
        if (
            not confirmed
            or len({v.requestId for v in items}) != len(items)
            or any(not v.prompt.strip() for v in items)
        ):
            raise ValueError

        async def one(v):
            try:
                result = await store.submit(key, v.requestId, v.prompt, v.aspectRatio, None)
                return {"taskId": str(v.requestId), **result}
            except (FileNotFoundError, ValueError):
                return {"taskId": str(v.requestId), "status": "conflict", "retryable": False}

        results = []
        try:
            async with asyncio.timeout(44):
                for start in range(0, len(items), 2):
                    results.extend(
                        await asyncio.gather(*(one(v) for v in items[start : start + 2]))
                    )
        except TimeoutError:
            for v in items[len(results) :]:
                try:
                    results.append(info(store.read(key, v.requestId)))
                except FileNotFoundError:
                    results.append(
                        {"taskId": str(v.requestId), "status": "not_submitted", "retryable": False}
                    )
        return {"items": results}

    async def history(
        key, page, pageSize, relatedTaskId, status, stage, keyword, startDate, endDate, includeStats
    ):
        rows = store.history(key, relatedTaskId, status, stage)
        if startDate and endDate and startDate > endDate:
            raise ValueError

        def match(row):
            day = datetime.fromtimestamp(row["createdAt"], UTC).date()
            return (
                (not startDate or startDate <= day)
                and (not endDate or day <= endDate)
                and (not keyword or keyword.casefold() in row.get("title", "").casefold())
            )

        rows = list(filter(match, rows))
        data = {"total": len(rows), "items": rows[(page - 1) * pageSize : page * pageSize]}
        if includeStats:
            folder = store.owner(key)
            folder.mkdir(parents=True, exist_ok=True, mode=0o700)
            data["stats"] = studio.metrics(folder, rows)
        return data

    async def deliver(key, taskId):
        return store.deliver(key, taskId)

    def register(name, description, model, action):
        async def run(ctx, **values):
            key = identity_from_context(ctx).model_api_key
            if not key:
                return tool_failure("CONFIG_MISSING", "缺少账户身份")
            try:
                return tool_success(await action(key, **values))
            except FileNotFoundError:
                return tool_failure("UNAVAILABLE", "当前账户没有可用记录或文件，勿重新提交。")
            except studio.SizeLimit:
                return tool_failure(
                    "SIZE_LIMIT", "无法在指定尺寸满足字节限制，请减小尺寸或改用 JPEG。"
                )
            except ValueError:
                return tool_failure("INVALID_ARGUMENT", "请检查阶段、授权与原任务参数。")

        register_strict_tool(
            mcp,
            name=name,
            description=description,
            parameters=model.model_json_schema(),
            args_model=model,
            fn=run,
            annotations=ToolAnnotations(
                readOnlyHint=action in (history, deliver),
                destructiveHint=False,
                idempotentHint=action not in (deliver, version),
                openWorldHint=action in (submit, get, batch),
            ),
        )

    register(
        "image_task_submit",
        "可能计费。先展示方案并取得预览授权，传 confirmed=true、"
        "stage=preview、独立 UUID requestId、prompt、aspectRatio。"
        "基于成功历史图改稿须确认底图和本次费用，传 sourceTaskId 和 sourceConfirmed=true，"
        "新建预览，比例可沿用。彻底重画用新编号，重试保持编号及参数不变。"
        "融合 1–4 张已导入或历史图片用 referenceTaskIds，替代 sourceTaskId，须确认参考图。"
        "1K 转最长边 768px。预览可见后确认构图，再单独确认 2K 费用。"
        "高清只传 stage=final、previewTaskId、confirmed、"
        "compositionConfirmed、highResolutionConfirmed 三项为 true。"
        "busy 表示本次未提交，稍后沿用原参数。状态未知禁止换号重提。",
        Submit,
        submit,
    )
    register(
        "image_task_get",
        "用原 taskId 取件。仅 running 且 retryable=true 按 retryAfterMs 续查。"
        "经同意传 background=true 可在内存中保留密钥，后台续查最长 10 分钟。"
        "stopBackground=true 只停后台续查，不取消上游任务。"
        "成功后用 media_deliver 取链接，勿重提。",
        Lookup,
        get,
    )
    register(
        "media_history_list",
        "分页查看本密钥七天内任务。relatedTaskId 查同源版本，status 和 stage 筛选。"
        "keyword 按作品名查，startDate 和 endDate 用 UTC 日期，includeStats 返回统计。"
        "running 用原 taskId 续查，unknown 禁止重提。",
        History,
        history,
    )
    register(
        "media_deliver",
        "按成功的 taskId 获取临时图片预览 url 和下载 downloadUrl，"
        "在当前对话用 Markdown 图片和下载链接交付，"
        "链接持有人可查看，最长十分钟。过期免费重新取件。",
        Task,
        deliver,
    )
    register(
        "image_import",
        "确认上传后以独立 UUID 导入单张 PNG/JPEG/WebP 的纯 Base64，原文件最多 2 MiB。"
        "返回参考图 taskId，不生成。",
        ImportImage,
        upload,
    )
    register(
        "image_transform",
        "免费另存。crop 为左、上、宽、高，宽高成对。cover 居中裁剪，contain 等比缩放。"
        "maxBytes 限制输出字节。",
        Transform,
        transform,
    )
    register(
        "media_version",
        "title 命名版本，select 选回该版，compareTaskId 对照同源图片。改稿仍须显式指定底图。",
        Version,
        version,
    )
    register(
        "media_preferences",
        "读取偏好，用户要求记住时 set 更新，clear 清空。仅供方案建议，不能代替授权。",
        Preferences,
        prefs,
    )
    register(
        "image_preview_batch",
        "展示全部方案并获得全部费用授权后提交 2–4 张预览，每项独立 UUID。"
        "按原编号逐项续查，未知不可重发。",
        Batch,
        batch,
    )
