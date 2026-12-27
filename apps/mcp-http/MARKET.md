# MetaOntic 云端助手独立提审

[用户接入指南](guide.html) 随服务部署到 `https://m.hadloop.com/guide`，从连接器凭证表单打开。

标识 `metaontic-cloud`，服务入口 `https://m.hadloop.com/mcp`。遵循 [WorkBuddy Connector 规范](https://open.workbuddy.cn/en/docs/connector)，通过密码字段向 HTTPS Authorization Bearer 注入单个模型密钥。市场模式每次 MCP 请求先访问上游模型列表验证身份。不要求用户提供部署令牌。密钥变更将切换历史空间，共享同一密钥即共享历史。

## 单独打包与检查

已有 Python 3.12 或 3.13 时，从仓库根目录直接执行 `python3 apps/mcp-http/package_connector.py`，只使用标准库。单独更新 Python 服务无需更换内容相同的 ZIP。

在 `apps/mcp-http` 下执行 `uv run --locked python smoke_market.py --public`，无需输入密钥。若返回 bearer，说明站点仍在基础模式。此时不要重新上传 ZIP。先确认既有静态令牌客户端的迁移安排，再明确选择市场模式部署。只有授权后的工具清单与实际取件通过才可认定接入成功。

## 构建候选包

从仓库根目录执行以下命令。使用 Python 3.12 或 3.13，无需 npm、专家或本地 stdio 连接器。

```bash
cd apps/mcp-http
uv sync --locked
uv run --locked ruff check .
uv run --locked ruff format --check .
uv run --locked pytest -q
uv run --locked python package_connector.py
```

输出到仓库的 `releases/1.0.0/workbuddy/connector/metaontic-cloud/metaontic-cloud-1.0.0.zip`。ZIP 根目录只含元数据、远程 MCP 配置、凭证表单和白底图标，脚本打印 SHA-512。同版本不同内容拒绝覆盖。独立版本取自 connector-meta.json。打包不部署也不上架。

## 部署与验收顺序

1. 确认域名、SSH 目标、证书和数据盘。切换现有站点会让原静态令牌客户端失效，应先迁移它们或保留独立旧站。单进程、持久工作目录，每份实例使用独占目录。公网入口需限制请求速率，禁用下载地址、请求体和鉴权头日志。不要将用户密钥写入部署配置。
2. 获准后在本目录使用 `./deploy.sh --market`（等效于 `MCP_AUTH_MODE=model-key ./deploy.sh`） 部署。市场域名新站默认 model-key。已有基础站未指定模式时，在同步前停止。其他域名默认保留原模式。回退旧模式用 `MCP_AUTH_MODE=bearer ./deploy.sh`。市场部署脚本仅检查健康、运行模式和匿名拒绝。
3. 从交互终端运行 `uv run --locked python smoke_market.py`，输入测试账户密钥。只读核验匿名拒绝、初始化、十二个工具及关键参数、连接和历史。测试密钥须能读模型列表。检查实际宿主能否连接、拒绝错误密钥并显示图片链接。
4. 经明确费用授权，提交一张预览，确认真实构图后另行确认高清费用。用原编号重查、从历史重新取件、验证另一账户无法取件和旧链接过期。记录脱敏结果，最后单独提交连接器 ZIP。无需切换现有专家依赖。平台标识是否可用以提审为准。

## 图片工具与数据保留

- image_task_submit 使用 Seedream 5.5。预览传 stage=preview、独立 UUID requestId、prompt、aspectRatio、confirmed=true。仅有明确本次授权才传 true。1K 原生图缩小到最长边 768px。高清传 stage=final、previewTaskId 和三项明确确认 confirmed、compositionConfirmed、highResolutionConfirmed。仅使用已保存预览作为参考重制 2K，每个预览最多发起一次高清。生成效果可能变化。
- 历史改稿须先确认同密钥的成功底图和新预览费用，传新 requestId、stage=preview、prompt、confirmed=true、sourceTaskId 和 sourceConfirmed=true，省略 aspectRatio 沿用底图比例。可基于预览或高清分支，原图不变。改稿高清仍须单独确认。
- media_history_list 可组合 relatedTaskId（任一有效版本）、stage 和 status，先过滤再分页。rootTaskId 归组，sourceTaskId 或 previewTaskId 指向直接上版，operation 区分 generate、edit、upscale。retainedUntil 是各版本独立到期的 Unix 秒数，已过期的祖先不会恢复。
- 中断后筛选 running，按原 taskId 续查。正常间隔 5 秒，临时通信失败后建议等待 10、20 秒，连续三次或文件校验失败时暂停自动查询，排查后手动续查。重放提交须使用相同编号与参数。
- image_task_get 按 taskId 查询，只有 running 且 retryable=true 才按间隔续查。提交中断或不明时保留 unknown，禁止换号重提。media_history_list 按创建时间倒序，支持 page、pageSize。每密钥最多 200 个有效任务。
- media_deliver 返回临时 HTTPS 图片地址 url 和附件下载地址 downloadUrl，持有者可查看，最长十分钟，服务重启失效。过期后凭原密钥重新取件。链接不应贴入日志或公开发布。
- 工作目录下 cloud-images 按密钥摘要分区。图片和任务元数据七天后停止访问，每小时清理，保留空编号目录避免迟到请求再次计费。目录不存密钥原文、提示词原文或上游下载链接。限制数据盘权限并监控容量与 inode。当前不支持多实例、视频或与桌面端同步。

## 图片工作流

- image_import 传独立 requestId、confirmed=true、base64Data（纯 Base64，源文件不超过 2 MiB）。支持静态 PNG、JPEG、WebP，最多 1200 万像素、单边 8192，导入后长边最多 4096，去除元数据。客户端需能读取用户授权的附件。禁止把文件路径、网址或凭证当图片。
- image_task_submit 可用 referenceTaskIds 代替 sourceTaskId。按提示词的参考顺序指定 1 至 4 个同账户成功编号，总计最多 24 MiB，第一张决定版本归属。sourceConfirmed 和 confirmed 都须为 true。非标准比例请显式指定 aspectRatio。
- image_preview_batch 仅在用户确认所有方案和张数后传 confirmed=true 与 variants 数组。每项包含 requestId、prompt、aspectRatio。每次 2 至 4 张，分组提交，逐项返回结果。busy、not_submitted、quota_exceeded 不表示生成成功，conflict 先核对原参数。部分成功不重发整批。
- image_transform 使用 requestId 和 sourceTaskId 免费生成独立 asset。crop 为左、上、宽、高的像素数组。width 和 height 成对指定，fit 可选 contain 等比缩放或 cover 居中裁切。format 支持 PNG、JPEG、WEBP。maxBytes 为硬上限，无法满足时返回 SIZE_LIMIT。成功后按实际 size、width、height 和 mimeType 验收。转 JPEG 时透明区填白。
- media_version 传 taskId 与 title 命名，select=true 选回该版本，compareTaskId 返回两版的临时链接。选中标记不覆盖旧图，改稿仍须明确指定底图。media_history_list 可按 keyword 搜索标题、按 startDate 和 endDate 筛选 UTC 自然日。includeStats=true 返回筛选结果的状态数、错误分布、生成成功率、平均完成耗时、文件字节与低磁盘告警。耗时包括等待取件时间。
- media_preferences 的 action 为 get、set 或 clear，按用户要求保存 style、aspectRatio 和 resolution。偏好持续保留至清除，不能自动授权。版本标题和选中标记随作品到期。账户目录的 studio.sqlite 可从旧任务按需建立，备份时保留原任务目录和数据库。

## 异步处理与运行限制

单次 HTTP 请求建议超时 60 秒。鉴权预算 10 秒，提交和单次查询各 45 秒，批量提交整体 44 秒。生成总耗时可以超过客户端单次超时。按 taskId 续查，成功后取件。仅 running 且 retryable 为真才自动续查。artifact_pending 表示产物尚未同步。参数、认证、支付、权限和限流错误返回 failed 与 errorCode。5xx 和提交回执不明保留 unknown。渠道当前没有已验证的按客户端编号对账接口，不能凭空恢复上游编号。

经用户同意在 image_task_get 传 background=true，检查 backgroundActive。续查最多十分钟，每账户最多四个后台任务，全局最多 32 个。凭证仅在当前进程内存中暂留，退出或重启后重新按原编号查询。每账户同时最多两次模型提交，全局四次。服务端本地图片处理并发上限为二。

## 可选私有对象副本

默认只写本地。已有支持原子重命名的私有对象存储挂载点时，可由运维单独运行 `uv run --locked python object_sync.py /mnt/private-media` 复制带校验值的有效图片。加 `--restore` 只补回缺失图片，校验不符时拒绝恢复。远端不含任务日志和偏好，无法单独恢复整个账户。须在存储侧为 media-v1 前缀设置过期策略，避免本地清理后残留。该命令不自动部署、挂载或创建外部服务。
