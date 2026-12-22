# MetaOntic Media MCP

`MetaOntic Media MCP` (`metaontic-media-mcp`) is a general-purpose stdio MCP server for AI assistants, agents, and third-party applications. It provides MetaOntic AI image generation, article illustrations, cover design, and visual content composition. It does not depend on a particular expert, agent, plugin, or host application, and keeps its existing npm package name and executable.

## 中文

### 能力

| 工具                     | 用途                                                                             | 费用                 |
| ------------------------ | -------------------------------------------------------------------------------- | -------------------- |
| `media_health_check`     | 读取本地运行状态和密钥是否已配置；不访问网络                                     | 免费                 |
| `media_connection_test`  | 请求 `GET https://ai.bileego.com/v1/models` 检查鉴权与服务连通性；不验证生图权限 | 不发起图片生成       |
| `media_model_list`       | 默认离线；checkAvailability=true 时查询账户模型列表，不验证调用权限              | 免费                 |
| `media_preferences_get`  | 查询当前默认图片模型及来源                                                       | 免费                 |
| `media_preferences_set`  | 设置或重置默认图片模型                                                           | 免费                 |
| `image_generate`         | 生成一张图片并保存到本机，返回素材信息及 MCP image 内容块                        | 可能产生模型服务费用 |
| `image_edit`             | 根据底图和有序参考图创作，保存新版本                                             | 可能产生模型服务费用 |
| `image_inspect`          | 本地读取元数据、导入和查询历史，不理解画面                                       | 免费                 |
| `asset_history`          | 查询作品版本和父子关系                                                           | 免费                 |
| `asset_get`              | 查看当前或指定版本                                                               | 免费                 |
| `asset_restore`          | 恢复指定版本，保留历史                                                           | 免费                 |
| `article_get`            | 读取当前或指定文章版本及配图位置                                                 | 免费                 |
| `article_history`        | 查看文章版本与当前指针                                                           | 免费                 |
| `article_restore`        | 恢复指定文章版本，保留历史                                                       | 免费                 |
| `article_image_replace`  | 使用已保存的图片版本替换配图并生成文章新版本                                     | 免费                 |
| `media_history_list`     | 分页、时间和收藏过滤                                                             | 免费                 |
| `media_history_search`   | 搜索标题、标签、模型与作品编号                                                   | 免费                 |
| `media_history_get`      | 查看当前版本和连续编辑引用                                                       | 免费                 |
| `media_history_favorite` | 收藏、取消和设置标签                                                             | 免费                 |
| `article_compose`        | 将已生成图片素材插入 Markdown，输出 Markdown 和离线 HTML；不生成图片             | 免费                 |

`article_compose` 的素材 `assetId` 可在同一用户、输出根和工作目录重启后复用，versionId 固定具体版本。未配置 API Key 时服务仍可启动、初始化并列出工具；仅依赖凭证的操作返回 `CONFIG_MISSING`。

连接后调用 `tools/list` 确认当前进程提供的工具。如果缺少 `article_compose`，请检查客户端固定的包版本，升级后重启 MCP 服务。

### 快速开始

需要 Node.js 22 或更高版本、npm/npx，以及 MetaOntic AI API Key。可在 [MetaOntic AI](https://ai.bileego.com/sign-up?aff=SuxW) 申请密钥。不要将真实密钥写入项目文件或聊天记录。

将 MCP 客户端配置为启动命令 `npx -y metaontic-media-mcp`，并通过该客户端的安全环境变量机制注入 `METAONTIC_API_KEY`。通用配置示例：

```json
{
  "mcpServers": {
    "metaontic-media": {
      "command": "npx",
      "args": ["-y", "metaontic-media-mcp"],
      "env": {
        "METAONTIC_API_KEY": "${METAONTIC_API_KEY}"
      }
    }
  }
}
```

上面的变量替换语法由客户端决定；部分客户端要求直接在用户级环境或凭证界面设置变量。请勿将 `${...}` 当成 MCP 协议本身的变量展开功能。

命令行直启：

```sh
METAONTIC_API_KEY='从安全存储注入' npx -y metaontic-media-mcp
```

固定版本启动（POSIX shell）。先查询公开版本，确认后将输出的完整版本号保存到客户端配置中，后续启动直接使用该版本。

```sh
VERSION="$(npm view metaontic-media-mcp version)" && echo "$VERSION" && npx -y "metaontic-media-mcp@$VERSION"
```

### 图片参数和结果

修改原图请使用 `image_edit`，传入 prompt 和有序 images，第一张为底图，最多四张。优先引用本工作空间返回的 assetId。仅在用户授权上传至 MetaOntic 并接受费用时编辑，失败不改用文生图。通过 `image_inspect` 查询历史或导入，例如 `{"image":{"localPath":"封面.png"}}`，须先由用户将文件放入输出根目录下的 imports 文件夹。仅接受单层 PNG/JPEG 文件名。仅模型编辑可用明确获授权的公网 HTTPS 图片直链 url。assetId、localPath、url 每项三选一，不接受重定向、内网、凭证或 Base64。

只调整尺寸时使用 `image_edit` 的 `mode=resize`，传入描述操作的 prompt、一张图片和 size 或 aspectRatio，不传 quality。此模式不联网。仅压缩时选 mode=compress，加 maxBytes（例如 100KB 用 100000），保持像素尺寸，不透明图片可能另存为 JPEG。

生成与模型编辑默认 aspectRatio=auto、resolution=auto、count=1。resolution 可选 1K 或另行授权的 2K，不提供原生 4K。精确像素使用 width 和 height（均为 1–4096 的整数），与明确比例冲突时返回 INVALID_ARGUMENT。21:9 和 2.35:1 在本地处理。兼容 quality（默认 preview，high 需明确授权）、size（例如 1440x1440，单边不超过 4096）和 fit（默认 contain 补透明边，cover 中心裁切）。本地缩放不提升模型细节。若需要转换，original 保存原图，images 返回实际交付文件；检查 warning。replace 指定 articleId 和 slot 时另存更新后的文章。

`image_generate` 接受 `prompt`（必填）、`aspectRatio`（可选）、`count`（可选，当前为 1）和 `purpose`。按上下文推断用途，例如 landscape 为 16:9、avatar 为 1:1、xiaohongshu_cover 为 3:4、wechat_cover 为 2.35:1。原有 cover 仍默认 16:9，illustration 与 general 默认 1:1。明确像素尺寸与比例冲突时先询问，不调用模型。多张请求按已授权的总数逐张完成，失败即停。提示词设计或配图建议不需要调用本工具；只有用户明确要求实际生成且调用方有授权时才调用。服务失败、超时或状态不明时不要自动重提。

MCP 工具结果包括结构化结果和文本内容；图片生成成功时还会附带标准 MCP image 内容块。客户端是否在对话中渲染图片由客户端自身决定。`article_compose` 写入 Markdown 图片相对路径和离线 HTML；这些路径不保证能直接在每种客户端对话窗口中显示。

### 文件保存

默认目录为当前用户主目录下的 `.metaontic-media/`，图片保存在 `images/`，组装文章保存在独立文章目录。可通过绝对路径环境变量 `METAONTIC_OUTPUT_DIR` 设置替代根目录。相对路径会被拒绝；工具只读取本 MCP 管理目录下的素材，不接受任意文件读取。文件使用独占创建，避免重名覆盖。应将该目录视为本地用户数据并自行纳入备份/清理策略。

### 费用、隐私与数据处理

健康检查不联网。连接测试只向固定地址 `https://ai.bileego.com/v1/models` 发送认证请求。图片生成会将提示词及服务所需参数发送至 MetaOntic AI，并可能消耗账户额度或产生费用；服务端负责鉴权、余额和限流。生成的图片由 MCP 进程写入本地输出目录。密钥仅从 MCP 进程环境变量读取，不会作为工具参数提供给模型，不写入工具结果或日志，也不会发送到其他域名。MCP 客户端、操作系统和服务商仍按各自策略处理对话、网络请求和账户数据。

### 错误码

| 错误码                                   | 含义                                         |
| ---------------------------------------- | -------------------------------------------- |
| `CONFIG_MISSING`                         | 未配置 `METAONTIC_API_KEY`                   |
| `INVALID_ARGUMENT`                       | 输入参数不符合工具 Schema                    |
| `IMAGE_AUTH`                             | 服务端鉴权失败或无生图权限                   |
| `IMAGE_TIMEOUT`                          | 生成等待超时；先检查服务端任务，不要重复提交 |
| `IMAGE_FAILED`                           | 图片任务失败或取消                           |
| `IMAGE_UNKNOWN`                          | 任务状态不明确；不要自动重试                 |
| `IMAGE_INVALID`                          | 上游未返回有效图片                           |
| `IMAGE_SAVE_FAILED`                      | 图片已生成但本地保存失败                     |
| `RUNTIME_NOT_READY` / `RUNTIME_DISPOSED` | 本地 MCP Runtime 状态异常                    |
| `TOOL_NOT_FOUND`                         | 工具名称未知                                 |
| `TOOL_EXECUTION_FAILED`                  | 未分类工具执行错误                           |

### 常见问题

- **没有密钥可以启动吗？** 可以。初始化、工具发现和健康检查可用；连接测试与生图会给出配置缺失结果。
- **能否测试生图权限而不付费？** 连接测试只查询模型列表，不验证生图权限。实际生图可能计费。
- **客户端没有显示图片怎么办？** 检查工具结果是否包含图片附件。也可使用 `article_compose` 返回的本地 Markdown/HTML 文件；显示本地文件的方式由客户端决定。
- **如何换密钥或升级？** 在客户端安全凭证设置中更新环境变量，然后重启 MCP 进程。升级时运行 `npx -y metaontic-media-mcp@<版本>`，或移除版本后使用 npm 当前 latest。
- **如何反馈？** 使用 [GitHub Issues](https://github.com/wxsimon2022/dsh-metaontic-media/issues)。不要在 issue 中粘贴 API Key、授权头或敏感服务响应。

## English

### Overview

MetaOntic Media MCP exposes local media tools over stdio and does not require DSH or WorkBuddy. It supports health checks, connection checks, image generation, and deterministic article assembly. Image generation may incur charges on the user's MetaOntic AI account. Text or image prompt planning alone does not call the image API.

### Quick start

Install Node.js 22 or newer. Get an API key from [MetaOntic AI](https://ai.bileego.com/sign-up?aff=SuxW) and inject it into the MCP process using the host's secure environment or credential mechanism. Do not place a real key in source control, tool arguments, or chat.

```sh
npx -y metaontic-media-mcp
```

Set `METAONTIC_API_KEY` in the client process environment. The optional `METAONTIC_OUTPUT_DIR` must be an absolute path and changes the root used for local media output.

### Tools

- `media_health_check`: local runtime/configuration status only; no network request.
- `media_connection_test`: authenticated model-list request to `/v1/models`; does not prove image-generation permission and does not create an image.
- `image_edit`: edit a base image with ordered references and save a new version. Charges may apply.
- `image_inspect`: import a permitted file or inspect local metadata and history without a model call.
- `image_generate`: one image per call; may incur service charges; returns metadata, local path, and an MCP image content block when the client supports it.
- `article_compose`: assembles previously generated workspace assets into Markdown and offline HTML; it does not invoke a model.

### Privacy and support

The API key is read from `METAONTIC_API_KEY`, sent only to `https://ai.bileego.com/v1`, and is not exposed as a tool argument or returned in results. Prompts and generation parameters are sent to MetaOntic AI only when a tool requiring the service is called. Generated files are saved locally. See [GitHub Issues](https://github.com/wxsimon2022/dsh-metaontic-media/issues) for support; never include credentials in reports.

The project currently declares `UNLICENSED`; no open-source license is implied by this package.

## 图片位置和预览

图片返回的 localPath 为输出根目录下的相对位置（images/文件名）。旧客户端若直接读取绝对路径，需先拼接配置的输出根目录。继续编辑请传 assetId，固定历史版本时加 versionId。输入 localPath 仍只用于授权的 imports 目录。每次最多预览前四项，原始字节合计不超过 8 MiB。预览缺失时查看 warning，已保存的素材可通过 asset_get 取回元数据。

## 选择图片模型

默认使用 Seedream 5.5，也可选 Seedream 5.0 Pro。DSH 在插件设置中选择，WorkBuddy Connector 仍只填写 API Key。可以直接对助手说“支持哪些图片模型？”“现在用的是什么模型？”“以后默认使用 Seedream 5.5”“这次用 Seedream 5.0 Pro 画一张沙漠照片”或“恢复默认图片模型”。

模型列表来自本地注册表，账户权限未验证。查询和保存不提交图片请求。独立 MCP 和同一系统用户下由 Connector 启动的 MCP 共用用户主目录下的 `.metaontic-media/preferences.json`，只保存偏好格式版本和模型 ID。DSH 单独使用宿主配置。请先检查客户端的 tools/list 是否有偏好工具，本地开发版与 npm 已发布版可能不同。
