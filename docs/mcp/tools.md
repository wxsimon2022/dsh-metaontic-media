# MCP 工具

当前开发版工具以公共注册表及下表为准。video_generate、video_query、video_cancel、video_download 属于后续规划，不注册到 tools/list。未来视频用声和参考音频由视频工具按模型能力处理。文章通过 article_compose 引用图片素材，不创建媒体生成任务。

以下工具由公共 `packages/tools` 注册，MCP Adapter 转换成标准 MCP `tools/list` 与 `tools/call`。全部工具参数均不接受 API Key。

连接后调用 `tools/list` 确认当前进程提供的工具。如果缺少 `article_compose`，请检查客户端固定的包版本，升级后重启 MCP 服务。

| 名称                    | 输入                                                                           | 说明                                                                                                                                                                                                        | 费用                       |
| ----------------------- | ------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- |
| `media_health_check`    | `{}`                                                                           | 检查 MCP 平台、版本、Runtime 和本地密钥配置状态。不会访问网络，不验证密钥或账户余额。返回 platform、version、runtimeStatus、configured。                                                                    | 无                         |
| `media_connection_test` | 可选 type（默认 image）                                                        | 仅在用户要求测试或排障时对 `/models` 发鉴权 GET；验证模型列表接口连通，不验证图片生成权限。返回结构化 success/code/message/httpStatus/models。                                                              | 不调用生图，不产生生图费用 |
| `media_model_list`      | 可选 type、operation                                                           | 本地注册表，不验证账户权限                                                                                                                                                                                  | 免费                       |
| `media_preferences_get` | {}                                                                             | 返回系统、用户、生效型号及来源                                                                                                                                                                              | 免费                       |
| `media_preferences_set` | imageModel 或 videoModel（二选一）                                             | 展示名、别名或完整 ID，null 重置                                                                                                                                                                            | 免费                       |
| `image_generate`        | `prompt` 必填；`aspectRatio`、`count`、`purpose`、`model` 可选                 | 仅在用户明确要求实际生成图片时调用。根据提示词生成并保存图片；`count` 仅支持 1，`purpose` 兼容 cover/illustration/general 及具体创作场景，返回素材引用和元数据；MCP 客户端同时尽可能收到标准 image 内容块。 | 可能产生费用               |
| `image_edit`            | prompt、images 必填，model 可选，其他见 Schema                                 | 按顺序参考、编辑或仅本地调整尺寸                                                                                                                                                                            | 模型编辑可能收费           |
| `image_inspect`         | image 必填                                                                     | 导入、元数据和版本历史，无视觉理解                                                                                                                                                                          | 免费                       |
| `asset_history`         | assetId                                                                        | 查询当前版本、版本列表及父子关系                                                                                                                                                                            | 免费                       |
| `asset_get`             | assetId、可选 versionId                                                        | 读取指定或当前图片                                                                                                                                                                                          | 免费                       |
| `asset_restore`         | assetId、versionId                                                             | 切换当前图片，保留历史                                                                                                                                                                                      | 免费                       |
| `article_compose`       | `markdown` 必填（1–100000 字符）；`images` 必填（0–10 项）；`failedSlots` 可选 | 将文章标记、已有素材和 alt 文本按指定位置组装为 Markdown 与离线 HTML。素材只限同一工作空间内的真实 assetId，不生成图片、不调用模型。                                                                        | 无                         |

`image_generate` 的 `prompt` 为 1–12000 字符；`aspectRatio` 可选，允许 `1:1`、`4:3`、`3:2`、`16:9`、`3:4`、`2:3`、`9:16`、`21:9` 和 `2.35:1`（本地输出），默认按场景映射，旧参数 cover 仍为 16:9，illustration 和 general 为 1:1；`count` 可选且仅支持 1；`purpose` 可选，默认 `general`。无效 Schema 返回 `INVALID_ARGUMENT`，缺 Key 返回 `CONFIG_MISSING`；失败/超时不自动重提。`article_compose` 可在相同用户和工作空间重启后引用 assetId，也不提供任意文件读取接口。具体安全错误见 [错误码](errors.md)。

## 参数兼容与默认值

已发布包的 image_generate 只有 prompt、aspectRatio、count、purpose，仍仅要求 prompt。保留原始七个比例和三种用途。新增 image_edit（prompt 和 images 必填）与本地 image_inspect。查看[完整 JSON Schema](image-schemas.json)。

- 默认 aspectRatio=auto、resolution=auto、count=1。优先精确宽高，再用明确比例、编辑底图、场景默认。兼容原 size、quality 及 fit、replace。尺寸与比例相互矛盾时不向模型提交。
- width、height 同时提供，正整数 1–4096。输出 outputSize 和 fileSize 分别来自真实文件像素与字节数，modelSize 表示模型原始文件实测尺寸。requestedCount 和 generatedCount 保留请求数与结果数。
- 1K、2K 分别使用比例对应的 preview、high 请求档位。auto 不自动升级。21:9 和 2.35:1 先请求 16:9，未指定宽高时分别本地输出 2520×1080 和 2350×1000。默认等比补边。没有原生 4K。单次仅 1 张，多张须获授权后逐张提交。
- 模型编辑每项引用仅选 assetId、localPath 或 url。只接受用户授权的公网 HTTPS 直链，固定解析后的公网 IPv4，无跳转、无鉴权转发。检查和本地操作只接收本地素材。参考图合计最多 24 MiB。

## 调用例

```json
{
  "name": "image_generate",
  "arguments": {
    "prompt": "民勤蜜瓜音乐专辑封面",
    "width": 1440,
    "height": 1440
  }
}
```

```json
{
  "name": "image_generate",
  "arguments": {
    "prompt": "Photorealistic green melon fields at the edge of an oasis, warm morning light",
    "aspectRatio": "16:9",
    "count": 1,
    "purpose": "cover"
  }
}
```

```json
{
  "name": "article_compose",
  "arguments": {
    "markdown": "# Example\n\n<!-- media:cover -->\n\nIntroduction.",
    "images": [
      {
        "slot": "cover",
        "assetId": "00000000-0000-4000-8000-000000000000",
        "alt": "Melon field at sunrise"
      }
    ]
  }
}
```

第二个例子中的 UUID 仅展示形状；实际调用必须使用当前工作空间内的真实素材编号。

## 图片编辑与历史

完整输入见[生成、编辑和检查的 JSON Schema](image-schemas.json)。以下编号为示例，运行时替换为真实返回值。

```json
{
  "name": "image_edit",
  "arguments": {
    "prompt": "只把图一人物的衣服换成图二的款式，保留脸、姿态和背景",
    "images": [
      { "assetId": "81f04778-670c-4376-a17f-aaf7c6ae69eb" },
      { "localPath": "衣服.png" }
    ],
    "replace": {
      "articleId": "869ea380-8285-4649-af7c-58eebd778ac6",
      "slot": "illustration-02"
    }
  }
}
```

不改文章时省略 replace。底图排第一，后续逐张注明用途。编辑后沿用 images[0].assetId，若更新文章则使用 article.articleId。image_inspect 输入为 `{"image":{"assetId":"81f04778-670c-4376-a17f-aaf7c6ae69eb"}}`，返回 image、history 和 latestAssetId。版本按保存顺序编号，历史分支看 parentId。跨进程使用作品 assetId 和可选 versionId，恢复时必须同时提供两者。

本地改尺寸用 `mode=resize`，传一张底图、prompt 和 size 或 aspectRatio，不传 quality；默认 contain 保留整图并补透明边，cover 居中裁切。模型模式默认 preview，high 只在用户明确授权后选择。size 为最终文件尺寸，单边 1–4096；original 是转换前文件，最终尺寸查 images[0] 的 width、height，失败时先核对 warning。本地压缩用 `mode=compress` 和 `maxBytes`（100KB 用 100000），保留像素尺寸，必要时将不透明图转为有损 JPEG。无法保留透明度或无法达标会明确失败。获准模型编辑时可以使用公网 HTTPS 图片直链。禁止直接提交内网 URL、Base64 或 API Key。

## 图片位置和预览

图片返回的 localPath 为输出根目录下的相对位置（images/文件名）。旧客户端若直接读取绝对路径，需先拼接配置的输出根目录。继续编辑请传 assetId，固定历史版本时加 versionId。输入 localPath 仍只用于授权的 imports 目录。每次最多预览前四项，原始字节合计不超过 8 MiB。预览缺失时查看 warning，已保存的素材可通过 asset_get 取回元数据。

## 模型选择示例

以下每行是独立的 tools/call 参数。最后两行涉及模型费用，须有创作授权。

```jsonl
{"name":"media_model_list","arguments":{"type":"image","operation":"edit"}}
{"name":"media_preferences_get","arguments":{}}
{"name":"media_preferences_set","arguments":{"imageModel":"Seedream 5.5"}}
{"name":"media_preferences_set","arguments":{"imageModel":null}}
{"name":"image_generate","arguments":{"prompt":"沙漠日出","model":"5.5"}}
{"name":"image_edit","arguments":{"prompt":"只改背景","images":[{"assetId":"已有素材ID"}],"model":"Seedream 5.0 Pro"}}
```

model 仅本次有效。模型生成与模型编辑返回 model、modelName 和 modelSource（explicit、user、system），并随素材版本保存。免费本地操作不接收 model。名称不明、含混、停用或能力冲突时不提交。列表中 accountVisibility 为 unverified，不调用 GET /models。默认查询图片模型；type=video 返回视频模型及已适配规格，type=text 当前没有媒体模型。checkAvailability=true 根据 type 查询对应账户可见性。偏好写入使用独立用户文件，凭证和服务地址无法通过此工具修改。

## 图文作品的独立预览与完整交付

article_compose、article_image_replace、article_get 和 article_restore 保留已有字段；新文章可返回 standaloneHtmlPath（输出根目录相对路径，article-preview.html）及 standaloneHtmlQuality（original 或 lightweight）。独立 HTML 内嵌真实图片，无需 images 目录；超预算时轻量化，失败时保留 article.md、article.html 和 images 目录并提示。旧版文章没有独立文件时不伪造路径。文章直接结果新增有序 articlePreviewSlots，与实际成功返回的图片块对应，首个 content 文本块仍为 JSON，后续按正文位置交付文本与图片。预览受原数量及字节预算限制，全部图片可在独立 HTML 或完整素材目录查看。宿主必须使用真实文件交付能力，不能将相对路径当作可访问 URL。

图文任务先获取所有获准的预览，再用 article_compose 组装完整文章让用户确认。再单独确认全部或指定图片的高清费用；成功后用 article_image_replace 逐个升级固定槽位，无需高清时直接交付确认过的图文预览。

## 异步图片任务恢复

获准的新预览可传预先生成的 UUID requestId（也是本地 taskId）。相同编号和相同输入只提交一次；重连后优先使用 image_task_get 查询该编号，不能因超时更换编号或调用同步工具重新生图。高清阶段无需 requestId，仍需 previewTaskId 和两次明确确认。

- running / queued：已有渠道任务，按 retryAfterMs 查询。
- running / submitting：等待提交受理，不另行提交。
- running / query_failed、artifact_unavailable、save_failed：查询、下载或保存尚未完成；retryable=true 时继续取件，不是生成失败。
- unknown 或 retryable=false：暂停自动轮询，检查账户、存储或渠道记录，不重提。
- failed：明确拒绝或渠道任务失败，不自动提交新任务。
- succeeded / saved：图片已保存并可取回；宿主仍需实际展示文件，不能只展示成功状态。

旧调用不传 requestId 仍兼容，但失去响应时不能保证跨进程防重。旧版遗留锁需人工核对。

## 单段短视频

新增 `video_task_submit`、`video_task_get`、`video_deliver`，保持原工具名称、图片生成 Schema 及旧调用；契约 v4 扩展连接测试、模型偏好和历史查询。按 [视频接入](../video.md) 确认方案、费用及参考素材上传，复用 requestId 和 taskId 查询与取件。

### 视频偏好及跨会话恢复

```json
{"name":"media_model_list","arguments":{"type":"video","operation":"image-to-video"}}
{"name":"media_preferences_get","arguments":{"type":"video"}}
{"name":"media_preferences_set","arguments":{"videoModel":"Seedance 2.0 Fast"}}
{"name":"media_connection_test","arguments":{"type":"video"}}
{"name":"media_history_list","arguments":{"type":"video","taskStatus":"running"}}
```

视频模型偏好返回 videoModel（旧图片调用仍返回 imageModel）。每次只允许设置一种模型；默认不指定 type 保持图片行为。任务历史本地查找不查询渠道，按原视频账户隔离，可收藏及搜索；明确任务后用 video_task_get 或 video_deliver。独立 Python HTTP MCP 继续使用原 v3 基础契约子集，不接入新视频能力。

## 创作工作室（v5）

| 工具          | 调用约定                                                                                                                                                                                  |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| media_profile | list、get、save、activate。无 profileId 的 get 读取当前档案，新建首个档案自动激活。品牌图片用 assetId 和 versionId，角色分 logo、product、person、background、style。                     |
| media_project | 使用 profileId，按 list、get、save 管理项目。支持搜索名称、简报、日历主题和筛选收藏。更新保留未传顶层字段，传入的数组或品牌对象整组替换。                                                 |
| media_plan    | start 为本地日历日期，days 为 1 至 31，topics 为有序选题。按选题排期，同一天可以有多个平台。指定档案时与已有项目日历去重，返回重复、剩余和空缺数量。只做费用估算时可仅传 usage 和 rates。 |
| media_compare | versions 按顺序传 2 至 4 个固定图片版本。返回预览元数据和相对第一版的宽高、字节差异。画面内容由能查看图片的宿主对照。                                                                     |
| media_export  | 明确要求后传 confirmed=true 和 items，或传 profileId、projectId、revision。每份最多 36 项、源文件合计 47 MiB。返回文件清单和 ZIP 交付信息。                                               |

保存或切换先读取最新 revision（首次为 0），确认用户意图再传 confirmed=true。STUDIO_CONFLICT 时重读并合并，不自动覆盖。STUDIO_UNAVAILABLE 表示宿主没有安全持久化或交付能力。STUDIO_LIMIT 时缩小项目或分批导出。

创作档案与 API 账户独立。工作室只使用本地资料，不抓取外部热榜或代发。选题去重忽略大小写、标点、全半角和空白，不保证语义去重。价格按用户提供的同币种单价和数量计算，有用量但缺单价时 estimate 为 null。示例为模拟价格。

```json
{
  "usage": { "previews": 2, "finals": 1, "videoSeconds": 5 },
  "rates": { "currency": "CNY", "preview": 0.1, "final": 0.5, "videoSecond": 1 }
}
```

平台取值为 wechat、rednote、douyin、channels、moments、general。文案导出示例

```json
{
  "confirmed": true,
  "items": [
    {
      "platform": "wechat",
      "content": { "kind": "text", "text": "民勤蜜瓜的采收日记" }
    }
  ]
}
```

图片和文章分别使用 image 和 article，传入作品及版本 ID。视频使用 video 和 taskId，只读取当前视频账户已成功保存的 MP4。导出不发起生成、上传或发布，须经宿主验证附件可打开后才说明已交付。

## image_design

本地操作只接收固定版本。review 传 versions（1–4 份），按顺序返回 images 和 reports。主色按 32 级间隔量化每通道为 8 档，取前六个色簇的平均色。contrast 是亮度标准差，changedFraction 是相对首张归一化采样点变化占比。profileId 可选，核对六位十六进制品牌色。此工具不识别字符或人脸。

compose 传 layout，可通过 media_project 的 designs 保存带名称的排版参数。像素原点在左上，文字 y 为首行基线。最多 24 层、4 个输出。单份目标边长最多 4096，合计最多 3200 万像素，底图像素乘层数最多 6400 万。默认等比补透明边，透明输出不能用 JPEG。仅用宿主已安装的中文字体（macOS 黑体及宋体、Windows 微软雅黑及宋体、Linux Noto CJK 系统字体）。无字体、无可绘制字形或透明 JPEG 时返回 IMAGE_UNSUPPORTED。请核对字形和导出裁切。

```json
{
  "action": "compose",
  "layout": {
    "base": {
      "assetId": "11111111-1111-4111-8111-111111111111",
      "versionId": "22222222-2222-4222-8222-222222222222"
    },
    "font": "sans",
    "layers": [
      {
        "kind": "rect",
        "x": 40,
        "y": 60,
        "width": 320,
        "height": 100,
        "color": "#192F40"
      },
      {
        "kind": "text",
        "x": 60,
        "y": 130,
        "text": "新品 168 元",
        "size": 44,
        "color": "#FFFFFF"
      }
    ],
    "outputs": [
      { "width": 1080, "height": 1080 },
      { "width": 640, "height": 640 }
    ]
  }
}
```

用真实底图版本替换示例 ID。image 图层用 source 指定素材，mask 可选且只读取对应目标框大小的 PNG 透明通道。每个结果以底图为父版本。按 reports.position 对照输出，检查 warnings 后再交付。
