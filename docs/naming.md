# 命名规范

仓库为 `dsh-metaontic-media`，根工程为 `metaontic-media-workspace`，产品为 MetaOntic媒体创作助手（英文名 MetaOntic Media）。DSH 插件标识为 `dsh-metaontic-media`，WorkBuddy 连接器和 MCP 服务均为 `metaontic-media`。

| 对象              | 规则                      | 正确示例                                                                                             | 错误示例        |
| ----------------- | ------------------------- | ---------------------------------------------------------------------------------------------------- | --------------- |
| 目录              | kebab-case                | image、video、task-manager、image-creator                                                            | taskManager     |
| 文件              | kebab-case                | image-service.ts、video-client.ts、config-provider.ts、image-generate-tool.ts、image-service.test.ts | ImageService.ts |
| 类                | PascalCase                | ImageService、VideoService、MetaOnticClient                                                          | imageService    |
| 接口              | PascalCase，不强制 I 前缀 | ConfigProvider、StorageProvider、ImageGenerator                                                      | config_provider |
| 函数与变量        | camelCase                 | generateImage、createVideo、queryTask、downloadAsset                                                 | GenerateImage   |
| 常量              | UPPER_SNAKE_CASE          | DEFAULT_TIMEOUT、MAX_RETRY_COUNT、DEFAULT_IMAGE_SIZE                                                 | defaultTimeout  |
| 工具名            | snake_case                | image_generate、image_edit、video_generate、video_query、asset_download                              | image-generate  |
| Agent 与 Skill ID | kebab-case                | image-creator、video-creator                                                                         | video_creator   |
| 包名              | @metaontic/media-*        | @metaontic/media-core                                                                                | mediaCore       |

## 工作区名称

| 目录               | 名称                       |
| ------------------ | -------------------------- |
| packages/core      | @metaontic/media-core      |
| packages/sdk       | @metaontic/media-sdk       |
| packages/tools     | @metaontic/media-tools     |
| packages/prompts   | @metaontic/media-prompts   |
| packages/contracts | @metaontic/media-contracts |
| packages/shared    | @metaontic/media-shared    |
| apps/dsh           | dsh-metaontic-media        |
| apps/mcp-http      | metaontic-mcp-http         |
| apps/workbuddy     | @metaontic/media-workbuddy |
