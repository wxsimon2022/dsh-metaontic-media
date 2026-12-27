"""独立市场连接器。只允许按当前请求所属账户取件。"""

from typing import Literal
from uuid import UUID

from mcp.server.fastmcp.utilities.func_metadata import ArgModelBase
from mcp.types import ToolAnnotations
from pydantic import ConfigDict, Field, StrictBool

from ..context import identity_from_context
from ..images import ImageStore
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
    sourceConfirmed: StrictBool = False
    previewTaskId: UUID | None = None
    compositionConfirmed: StrictBool = False
    highResolutionConfirmed: StrictBool = False


class Task(Args):
    taskId: UUID


class History(Args):
    relatedTaskId: UUID | None = None
    status: Literal["running", "failed", "unknown", "succeeded"] | None = None
    stage: Literal["preview", "final"] | None = None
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
                or (not aspectRatio and not sourceTaskId)
                or bool(sourceTaskId) != sourceConfirmed
                or previewTaskId
                or compositionConfirmed
                or highResolutionConfirmed
            ):
                raise ValueError
        elif (
            not (previewTaskId and compositionConfirmed and highResolutionConfirmed)
            or sourceTaskId
            or sourceConfirmed
            or requestId
            or prompt
            or aspectRatio
        ):
            raise ValueError
        return await store.submit(key, requestId, prompt, aspectRatio, previewTaskId, sourceTaskId)

    async def get(key, taskId):
        return await store.get(key, taskId)

    async def history(key, page, pageSize, relatedTaskId, status, stage):
        rows = store.history(key, relatedTaskId, status, stage)
        return {"total": len(rows), "items": rows[(page - 1) * pageSize : page * pageSize]}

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
                idempotentHint=action != deliver,
                openWorldHint=action in (submit, get),
            ),
        )

    register(
        "image_task_submit",
        "可能计费。先展示方案并取得预览授权，传 confirmed=true、"
        "stage=preview、独立 UUID requestId、prompt、aspectRatio。"
        "基于成功历史图改稿须确认底图和本次费用，传 sourceTaskId 和 sourceConfirmed=true，"
        "新建预览，比例可沿用。彻底重画用新编号，重试保持编号及参数不变。"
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
        "成功后用 media_deliver 取链接，勿重提。",
        Task,
        get,
    )
    register(
        "media_history_list",
        "分页查看本密钥七天内任务。relatedTaskId 查同源版本，status 和 stage 筛选。"
        "running 用原 taskId 续查，unknown 禁止重提。",
        History,
        history,
    )
    register(
        "media_deliver",
        "按成功的 taskId 获取临时 PNG 预览 url 和下载 downloadUrl，"
        "在当前对话用 Markdown 图片和下载链接交付，"
        "链接持有人可查看，最长十分钟。过期免费重新取件。",
        Task,
        deliver,
    )
