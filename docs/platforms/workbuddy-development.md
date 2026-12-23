# WorkBuddy 本地开发与验收

使用 Node.js 22 与 pnpm 10.20.0。正式 WorkBuddy 产品只有 MetaOntic AI Connector 和 MetaOntic自媒体助手 Expert；文章写作、图片创作、智能配图 Skill 均作为 Expert 内部资源，不单独发布。

## 构建和打包

```sh
pnpm build:workbuddy
pnpm pack:workbuddy
pnpm verify:workbuddy
```

正式构建目录为 `dist/workbuddy/connector/` 与 `dist/workbuddy/expert/`。本地候选归档为 `releases/{version}/workbuddy/connector/metaontic-ai-{version}.zip` 和 `releases/{version}/workbuddy/expert/metaontic-creator-{version}.zip`。正式 Connector 经 npm 精确依赖验证后另行归档到 `releases/workbuddy/connector/{connectorVersion}/revisions/rN/`。Connector 只包含 connector-meta.json、token-schema.json、icon.png、mcp.json；Expert 包含官方清单、Agent、头像和三个 Skill 文件。

WorkBuddy Expert 补丁包不递增基础版本，归档于 `releases/{version}/patchN/`，从 `patch1` 开始递增；补丁版本标签为 semver 预发布格式 `{version}-patchN`。使用 `pnpm patch:workbuddy:expert` 生成，使用 `pnpm verify:workbuddy:expert:patch` 校验，基础归档和 `release-manifest.json` 保持不变。

## 连接器预览

`pnpm preview:workbuddy` 将 token-schema 写入 `.preview/workbuddy/index.html`，供本地表单体验。它不属于正式构建产物。自定义连接器调试配置可使用本地 `dist/mcp/index.js`，正式 Connector 则用 npx 固定版本启动已发布的 MCP 包。两种模式不能混作市场包配置。

## 协议验收

本地 Connector 验证会用已打包 MCP tgz 启动 npx 子进程，并执行 MCP initialize、tools/list、tools/call。使用 Mock 上游，不消耗模型额度。该结果不代表 WorkBuddy 客户端已完成真实连接器发现或专家会话验证。

## WorkBuddy 客户端验收

先提交并确认 Connector 已上架，使用用户自己的 API Key 在 WorkBuddy 安全表单配置。然后安装 Expert 并确认 `dependencies.connectors` 解析到 `metaontic-ai`，检查三个内部技能、工具命名空间及实际图片附件展示。只有用户明确要求实际生图时才调用计费工具。未经用户授权不提交付费请求。
