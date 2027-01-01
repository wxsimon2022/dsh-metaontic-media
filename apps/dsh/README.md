# MetaOntic for DeepSeek Harness · 自媒体创作、图片设计与备课

`dsh-metaontic-media` 是 DeepSeek Harness（DSH）的原生插件。它提供四个独立预设，适合需要在同一工作环境中写文章、做视觉设计或准备课堂材料的用户。

[GitHub 项目](https://github.com/wxsimon2022/dsh-metaontic-media) · [npm 插件](https://www.npmjs.com/package/dsh-metaontic-media) · [问题反馈](https://github.com/wxsimon2022/dsh-metaontic-media/issues)

## 如何开始？

在支持 npm 插件的 DSH 环境中按包名 `dsh-metaontic-media` 安装并启用插件，再选择一个预设。仅写方案或根据教材备课时，可以直接从下面的例子开始。需要生成图片或视频时，在插件设置中配置 MetaOntic AI API Key，先核对模型和费用。

| 预设                | 试着这样说                                                                |
| ------------------- | ------------------------------------------------------------------------- |
| MetaOntic自媒体助手 | 写一篇民勤蜜瓜的公众号文章，设计封面和两张配图。确认配图后导出独立 HTML。 |
| MetaOntic图片设计师 | 参考商品照片提出两种海报方案，保留包装文字，先不生成。                    |
| MetaOntic备课助手   | 根据这份字幕设计一堂 40 分钟的课，给出课件提纲和分层练习。                |
| MetaOntic英语老师   | 按这份英语课文设计一场购物对话，配上追问与分层练习。                      |

## 当前能力

- 备课助手依据公开课实录、字幕或教材编写教案与课件，逐单元梳理知识并提供分层作业、教师解析。基础备课无需媒体密钥。视频理解取决于宿主能力。可选用[教育 MCP](https://github.com/wxsimon2022/dsh-metaontic-media/blob/master/apps/mcp/education.md) 导出本地 PPTX、Word 与备课 ZIP，无法导出时提供逐页讲稿。
- 自媒体文章、推广文案、标题设计与润色。
- 专业视觉设计：主动推荐画幅和风格，确认创作方案后生成封面、海报、商品图片，支持连续改图与多图参考。
- 异步图片任务查询、最长边 768px 预览与二次确认后的 2K 高清生成。
- 付费生图、改图及预览/高清提交前由 DSH 宿主弹窗确认。
- 短视频脚本、单段文生视频和首帧图生视频，支持异步查询与 MP4 交付，付费提交前由宿主确认。
- 图片尺寸检查、调整与压缩。
- 文章配图规划、整篇图文预览、Markdown 与独立 HTML 排版、指定插图替换。
- 图片和文章版本查看、恢复，作品历史搜索、收藏与标签。
- 图片与视频模型偏好设置，默认 Seedream 5.5 和 Seedance 2.0 Mini；可选 Seedream 5.0 Pro、Seedance 2.0 Fast，支持分别查询账户可见性及跨会话视频任务恢复。

文本创作由宿主模型完成，实际生图与模型编辑需要 MetaOntic AI 账户并可能收费。历史搜索不识别画面，视频参数在对话中确认，长视频续拍和拼接尚未开放。真实宿主表现及已安装版本的能力以实际使用为准。

## 常见问题

**其他 MCP 客户端应该安装哪个包？** 支持 stdio 的客户端可直接接入[媒体 MCP 服务](https://www.npmjs.com/package/metaontic-media-mcp)。本插件需要 DSH 宿主提供预设和交互界面。

**基础备课能直接导出 PPTX 吗？** 取决于宿主或已连接的教育工具。缺少文件导出能力时，可以先交付逐页讲稿。

## English

`dsh-metaontic-media` is a native DeepSeek Harness plugin. Install it through the host's npm plugin support and choose the content creator, visual designer or lesson planner preset. Try drafting a post, comparing poster layouts or adapting a classroom transcript. Configure a MetaOntic AI API key for paid image and video generation. Editable lesson files require a compatible host or the optional education MCP server.

本地排版使用 [@resvg/resvg-wasm 2.6.2 源码](https://github.com/yisibl/resvg-js/tree/v2.6.2)，采用 [MPL-2.0](https://www.mozilla.org/MPL/2.0/) 许可。字体由本机提供。
