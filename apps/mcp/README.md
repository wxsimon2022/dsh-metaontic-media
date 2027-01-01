# MetaOntic Media MCP · Seedream 图片编辑与 Seedance 视频生成

`metaontic-media-mcp` 是面向兼容 Model Context Protocol（MCP）的客户端的 stdio 服务。可为文章插入配图、导出独立 HTML，使用 Seedream 生图和改图，或用 Seedance 从文字或首帧图片生成短视频。无需先安装 DSH 插件或 WorkBuddy。

[GitHub 项目](https://github.com/wxsimon2022/dsh-metaontic-media) · [快速开始](https://github.com/wxsimon2022/dsh-metaontic-media/blob/master/docs/mcp/quickstart.md) · [工具契约](https://github.com/wxsimon2022/dsh-metaontic-media/blob/master/docs/mcp/tool-contract.json) · [DSH 插件](https://www.npmjs.com/package/dsh-metaontic-media)

## 如何连接 MCP 客户端？

使用 Node.js 22 和 npx。先运行 `npm view metaontic-media-mcp version`，把返回并核准的精确版本替换到下方配置的 `X.Y.Z`，再合并到客户端配置。

```json
{
  "mcpServers": {
    "metaontic-ai": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "metaontic-media-mcp@X.Y.Z"]
    }
  }
}
```

先调用 `media_health_check` 检查本机服务。需要模型调用时，通过客户端的安全配置注入 `METAONTIC_API_KEY`，再用 `media_connection_test` 验证。参阅 [Codex](https://github.com/wxsimon2022/dsh-metaontic-media/blob/master/docs/mcp/clients/codex.md)、[Claude Desktop](https://github.com/wxsimon2022/dsh-metaontic-media/blob/master/docs/mcp/clients/claude-desktop.md) 和 [Cursor](https://github.com/wxsimon2022/dsh-metaontic-media/blob/master/docs/mcp/clients/cursor.md) 示例。

## 可以怎样使用？

- “把我选中的商品图缩放到 800×800，再压缩到 100000 字节以内。”本地处理不调用图片模型。
- “用这张产品照做首帧，先给我一个 10 秒的镜头方案。”由宿主完成脚本，确认费用后才提交视频任务。
- “只换第二张插图，其他位置保持不动。”基于已保存的文章版本替换指定配图。

**任务完成后没有看到图片怎么办？** 先查询原任务并取回已有版本。由客户端展示实际文件，避免重新提交产生额外费用。参阅[交付与错误处理](https://github.com/wxsimon2022/dsh-metaontic-media/blob/master/docs/mcp/errors.md)。

## 当前能力

- **图片生成**：根据描述生成图片，异步提交、查询实际产物并保存本地素材；支持按原任务 ID 恢复取件、预览请求防重与素材版本防重
- **短视频生成**：Seedance 文生视频、首帧图生视频，确认授权后异步提交、查询及 MP4 文件交付
- **图片编辑**：基于原图和有序参考图生成新版本
- **本地图片处理**：导入授权图片、检查元数据、调整尺寸与压缩
- **文章排版**：按正文位置组装真实图片，提供顺序图文内容、Markdown、独立 HTML 和指定配图替换
- **版本管理**：查看、恢复图片及文章版本，保留历史
- **创作历史**：分页、时间筛选、标题及标签搜索、收藏
- **模型管理**：默认 Seedream 5.5，可选 Seedream 5.0 Pro，保存偏好并查询账户模型可见性
- **服务检查**：查看运行状态、连接状态及配置情况

- **预览与高清**：向调用方提供先确认画幅、风格、设计方案及预览授权的创作指引，使用 1K 原生档生成最长边 768px 的本地预览，确认构图并另行确认高清生成后再调用 2K 模型。

当前提供 32 项公开工具。文章文本由调用方创作，MCP 不独立生成文章正文。历史搜索不识别图片画面，模型可见性不等于调用权限。实际生图和模型编辑可能收费，本地处理不调用图片模型。支持单段 4–15 秒、480p/720p；未开放续拍、拼接和多参考素材。

### 能力工具清单

| 工具                     | 能力                                                 |
| ------------------------ | ---------------------------------------------------- |
| `media_health_check`     | 查看运行状态及密钥配置情况                           |
| `media_connection_test`  | 按需检查模型服务连接                                 |
| `media_model_list`       | 查看本地图片或视频模型目录                           |
| `media_preferences_get`  | 查看当前模型偏好                                     |
| `media_preferences_set`  | 选择模型并保存偏好                                   |
| `image_generate`         | 按照描述生成图片                                     |
| `image_edit`             | 连续改图、多图参考及本地调整尺寸与压缩               |
| `image_design`           | 本地文字与图层排版、多尺寸输出、主色和版本差异评估   |
| `image_inspect`          | 查看图片信息和素材版本                               |
| `image_task_submit`      | 提交预览或已确认的高清图片任务                       |
| `video_task_submit`      | 提交已确认的单段视频任务                             |
| `video_task_get`         | 查询同一视频任务并保存 MP4                           |
| `video_deliver`          | 免费准备已保存视频文件                               |
| `media_profile`          | 管理多个本地创作账号、写作偏好和品牌参考图           |
| `media_project`          | 保存项目、日历、平台稿和版本引用，按关键词或收藏筛选 |
| `media_plan`             | 选题去重、排期和按提供单价估算费用                   |
| `media_compare`          | 按顺序核对指定图片版本的预览与实测规格               |
| `media_export`           | 将文案、固定版本素材、日历和成片按平台打包           |
| `image_task_get`         | 查询同一任务并获取实际图片                           |
| `asset_history`          | 查看图片历史版本                                     |
| `asset_get`              | 读取指定图片版本                                     |
| `media_deliver`          | 免费准备指定图片或图文版本的交付文件                 |
| `asset_restore`          | 恢复历史图片版本                                     |
| `article_compose`        | 将已有图片按位置组装成图文作品                       |
| `article_get`            | 查看指定文章版本                                     |
| `article_history`        | 查看文章的历史版本                                   |
| `article_image_replace`  | 替换文章指定位置的配图                               |
| `article_restore`        | 恢复历史文章版本                                     |
| `media_history_favorite` | 收藏或取消收藏作品                                   |
| `media_history_get`      | 查看作品历史详情                                     |
| `media_history_list`     | 分页查看作品及视频任务历史                           |
| `media_history_search`   | 搜索标题及标签等作品信息                             |

## 接入与支持

[接入指南](https://github.com/wxsimon2022/dsh-metaontic-media/blob/master/docs/mcp/README.md) · [MetaOntic AI](https://ai.bileego.com/sign-up?aff=SuxW) · [问题反馈](https://github.com/wxsimon2022/dsh-metaontic-media/issues)

实际能力以安装版本为准。客户端图片预览效果取决于宿主；请勿公开密钥。项目声明 UNLICENSED，不代表授予开源许可。

## English

Run `metaontic-media-mcp` with Node.js 22 over stdio. Use `media_health_check` before configuring model access. MetaOntic Media MCP provides image generation and editing, asynchronous task submission and retrieval, preview-first creation with separate HD confirmation, local image processing, article assembly, asset version history, favorites, model preferences and service checks. It supports asynchronous single-clip text-to-video and first-frame image-to-video generation. It does not independently write article text. Model calls may incur charges; model visibility does not guarantee generation permission. See the integration guide above for setup and client-specific limitations.

本地排版使用 [@resvg/resvg-wasm 2.6.2 源码](https://github.com/yisibl/resvg-js/tree/v2.6.2)，采用 [MPL-2.0](https://www.mozilla.org/MPL/2.0/) 许可。字体由本机提供。
