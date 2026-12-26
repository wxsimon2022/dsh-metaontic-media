# MetaOntic Media · WorkBuddy 与 DeepSeek Harness 的 AI 创作与备课助手

[English](README.en.md) · [媒体 MCP 快速开始](docs/mcp/quickstart.md) · [教育 MCP](apps/mcp/education.md) · [AI 文档索引](llms.txt)

**MetaOntic Media**（`dsh-metaontic-media`）为腾讯 WorkBuddy 和 DeepSeek Harness（DSH）提供四个 AI 助手。创作者可以写公众号文章、生成配图、排版并导出图文 HTML，也可以用 Seedream 编辑图片、用 Seedance 制作短视频。教师可以从公开课字幕或教材出发，制作可编辑的 PPTX 课件、Word 教案和分层作业。

## 我该选哪个专家？

| 我想做什么                       | WorkBuddy 专家与对应的 DSH 预设                                                                 | 可以得到什么                                                             |
| -------------------------------- | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| 写公众号、小红书笔记或制作短视频 | [AI自媒体创作专家 · MetaOntic自媒体助手](apps/workbuddy/experts/copywriter/README.md)           | 带真实配图的 Markdown、素材目录、内嵌图片的独立 HTML，或单段 MP4         |
| 做海报、商品主图、改图或压缩图片 | [AI专业视觉设计师 · MetaOntic图片设计师](apps/workbuddy/experts/image-designer/README.md)       | 可比较的设计方案、预览图、按授权生成的高清图，或满足尺寸和体积要求的文件 |
| 备公开课、梳理单元知识或出题     | [AI教学设计与备课助手 · MetaOntic备课助手](apps/workbuddy/experts/lesson-planner/README.md)     | 教学设计、逐页讲稿、课件、课堂练习、分层作业和独立教师答案               |
| 小学英语备课                     | [MetaOntic小学英语教师 · MetaOntic英语老师](apps/workbuddy/experts/metaontic-english/README.md) | 公开课分析、教案、双语逐字稿、课件、单元复习与分层练习                   |

## 从哪里开始？

- **[腾讯 WorkBuddy](apps/workbuddy/README.md)**。按上表查找专家。自媒体助手使用 MetaOntic AI 连接器，图片设计师内置媒体 MCP 启动配置。两个教育专家均依赖 MetaOntic 教育助手，WorkBuddy 在进入对话前统一处理连接。
- **[DeepSeek Harness](apps/dsh/README.md)**。使用 [dsh-metaontic-media 插件](https://www.npmjs.com/package/dsh-metaontic-media)，按任务选择创作、图片设计或备课预设。
- **[其他 MCP 客户端](docs/mcp/quickstart.md)**。准备 Node.js 22 和 npx，按客户端指南配置 [metaontic-media-mcp](https://www.npmjs.com/package/metaontic-media-mcp)，先用 `media_health_check` 检查本地启动，再按需验证账户。可查看 [Codex](docs/mcp/clients/codex.md)、[Claude Code](docs/mcp/clients/claude-code.md)、[Claude Desktop](docs/mcp/clients/claude-desktop.md) 和 [Cursor](docs/mcp/clients/cursor.md) 的配置示例。

[MetaOntic AI 官网](https://ai.bileego.com/) · [申请 API Key](https://ai.bileego.com/sign-up?aff=SuxW) · [凭证与本地文件说明](docs/mcp/authentication.md)

## 可以直接试的任务

### 公众号图文排版

> 写一篇介绍民勤蜜瓜的公众号文章，给出封面和两张正文插图方案。我确认后再配图，最后交付能离线打开的 HTML。

正文由宿主模型撰写。图片就位后可以只替换第二张插图，保留其他配图和正文。需要继续修改时，可以按标题或标签搜索历史作品，查看和恢复版本。历史搜索不识别图片画面。

### 商品海报与多尺寸改图

> 用这张羊肉商品照设计一张竖版海报，只写“民勤羊肉”。给我两种构图方向，先不出图。

默认图片模型为 Seedream 5.5，也可选择 Seedream 5.0 Pro。确认方案和费用后，先用 1K 原生档生成图片，再在本地制作最长边 768px 的预览。看到预览并确认构图后，另行决定是否付费生成 2K 高清图。模型编辑无法保证未修改区域逐像素一致。

### 文生视频与首帧图生视频

> 用这张瓜田照片做首帧，设计一段 10 秒、16:9 的丰收短视频。镜头从瓜叶推向果实，先给我看镜头脚本。

Seedance 支持单段 4–15 秒、480p 或 720p 视频。确认画幅、时长、清晰度与费用后异步提交，按原任务查询并取回 MP4。当前不提供长视频续拍、拼接或独立音频创作。

### 从公开课字幕生成整套备课资料

> 根据这节三年级英语公开课的字幕设计一堂 40 分钟的课。把教案环节对应到 PPT 页码，学生题单和教师答案分开发。

[教育 MCP](apps/mcp/education.md) 可在本机导出可编辑课件、Word 文档和资料包。提供实录证据与分析后可附公开课分析报告，板书 PNG 依赖本机 Chrome。没有实录时可以用教材备课。外研教师平台登录、课例访问和字幕采集需要相应授权。

## 常见问题

### 哪些操作需要 API Key？

写作和提示词设计由宿主模型完成。媒体 MCP 的本地缩放、压缩和版本恢复不调用图片模型。实际生图、模型改图和视频生成需要可用的模型权限，可能收费。模型可见性不保证调用权限。WorkBuddy 教育连接器通过独立表单验证 API Key，独立本地教育 MCP 可离线导出文件。请勿在聊天或仓库中公开密钥。

### 图片已生成但看不到，应该重新生成吗？

先查询原任务，取回已生成的图片版本，再由宿主展示附件。文件路径和任务编号不能证明用户已经看到图片。参阅[本地文件交付](docs/mcp/README.md)及[错误码](docs/mcp/errors.md)。

### 媒体 MCP、教育 MCP 和 HTTP MCP 有什么区别？

| 服务                                                 | 适用场景                                       | 能力依据                                                       |
| ---------------------------------------------------- | ---------------------------------------------- | -------------------------------------------------------------- |
| [媒体 MCP](apps/mcp/README.md) · TypeScript stdio    | 图片生成与编辑、文章配图排版、短视频、作品管理 | [26 项公开工具契约](docs/mcp/tool-contract.json)               |
| [教育 MCP](apps/mcp/education.md) · TypeScript stdio | 外研课例、字幕记录、Word、PPTX、备课 ZIP       | [教育工具定义](packages/tools/src/education/tools.ts)          |
| [HTTP MCP](apps/mcp-http/README.md) · Python FastMCP | Streamable HTTP 探活、连接测试和模型列表       | [开发说明](apps/mcp-http/DEVELOPMENT.md)，当前不生成图片或视频 |

本文介绍主线源码能力。实际可用功能取决于安装版本、宿主、授权与模型权限。发布前请核对事实和素材使用权。

[技术架构](docs/architecture.md) · [双端兼容性](docs/compatibility.md) · [MCP 工具说明](docs/mcp/tools.md) · [发布手册](docs/release.md) · [更新记录](CHANGELOG.md)
