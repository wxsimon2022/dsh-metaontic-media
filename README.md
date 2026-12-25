# MetaOntic 创作与备课助手

为创作者和教师提供三个独立角色，支持文章、图片、短视频创作和课堂备课。

[MetaOntic AI 官网](https://ai.bileego.com/) · [申请 API Key](https://ai.bileego.com/sign-up?aff=SuxW)

## 专家

- **MetaOntic自媒体助手**：内容策划、文章写作、图片创作、图文排版及短视频创作。
- **MetaOntic图片设计师**：专注海报、商品图、插画、品牌视觉和参考改图，提供专业设计方案及分阶段预览确认。
- **[MetaOntic备课助手](apps/workbuddy/experts/lesson-planner/README.md)** 结合公开课、字幕或教材准备教案和 PPT，逐单元梳理知识，编写分层作业和教师解析。

自媒体助手和图片设计师共用 MetaOntic AI 媒体能力。基础备课可直接使用附件。教育连接器通过 API Key 授权，支持可编辑 PPTX、Word、板书和整套备课 ZIP。视频读取由宿主提供，受限时可用逐字稿备课并交付逐页讲稿。

## 创作能力

- **文章与文案**：公众号文章、小红书笔记、品牌介绍、产品推广、标题优化、改写润色
- **图片创作**：封面、插画、摄影风格图片、产品宣传图、社交媒体视觉
- **预览确认**：先生成 1K 原生图片及最长边 768px 的本地预览，确认构图后再单独确认是否生成 2K 高清图
- **短视频创作**：镜头脚本、Seedance 单段文生视频和首帧图生视频，确认时长、画幅、清晰度和费用后异步生成。
- **连续改图**：基于原图修改局部内容、多图参考、延续人物与系列风格
- **图片处理**：检查尺寸、调整比例、精确像素输出、压缩文件
- **图文排版**：规划封面和正文配图，整体预览确认后升级高清，输出 Markdown、素材目录与可独立打开的内嵌图片 HTML
- **作品管理**：查询历史、收藏、标签、版本查看与恢复
- **模型选择**：默认 Seedream 5.5，可选 Seedream 5.0 Pro，支持偏好保存和账户模型可见性查询

## 创作示例

- 根据这节公开课的字幕，设计 40 分钟的教案和配套课件，标出学生容易卡住的地方。
- 写一篇介绍民勤蜜瓜的公众号文章，语气真实自然。
- 为文章设计封面和两张风格统一的正文配图。
- 将上一张图片的背景改为秋天的戈壁，保留人物特征。
- 找到上周收藏的作品，从第二版继续创作。
- 只替换文章第二张插图，保留其他内容。

## 使用平台

- [DeepSeek Harness](apps/dsh/README.md)：原生创作与备课预设。
- [腾讯 WorkBuddy](apps/workbuddy/README.md)：自媒体专家、图片设计师、备课助手与 MetaOntic AI Connector。
- [教育 MCP](apps/mcp/education.md)：可选的外研教师平台选课与课堂字幕分段整理工具，支持本地试用。
- [通用 MCP](apps/mcp/README.md)：为兼容 MCP 的智能助手提供媒体能力。
- [独立 HTTP MCP（Python）](apps/mcp-http/README.md)：基于 Streamable HTTP 的独立服务，提供 `system_ping`、`media_connection_test` 和 `media_model_list`。

## 技术架构

仓库采用 TypeScript + Python 混合架构。DSH、stdio MCP、WorkBuddy 及公共模块继续使用 TypeScript strict、ESM 和 pnpm workspace；`apps/mcp-http` 使用 Python、官方 FastMCP 和独立 `uv` 依赖管理，不纳入 pnpm workspace，不影响现有构建、测试和发布流程。HTTP MCP 当前提供探活、模型连接测试和模型列表查询，不实现图片、文章或视频生成，也不代理现有 22 个媒体工具。

## 使用边界

文章写作和提示词设计由宿主模型完成，不额外消耗 MetaOntic 图片额度。实际生图与模型编辑可能收费；本地尺寸调整、压缩和版本恢复不调用图片模型。模型可见不代表实际调用权限。历史搜索匹配标题、标签、模型和作品编号，不识别图片画面。模型不能保证未修改区域像素完全一致。

短视频采用独立异步任务；长视频续拍、拼接和独立音频创作尚未开放。仓库能力与已安装版本可能不同，请以实际可用功能为准。请勿公开 API Key，发布前核对事实和素材使用权。

接入与维护资料见 [MCP 文档](docs/mcp/README.md)、[HTTP MCP 开发说明](apps/mcp-http/DEVELOPMENT.md)、[发布手册](docs/release.md)。
