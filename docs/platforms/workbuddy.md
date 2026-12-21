# WorkBuddy 适配器

[本地开发、表单预览、Skill 安装和 MCP 调试](workbuddy-development.md)

WorkBuddy 交付 Expert、Skill 和独立 Connector。Connector 标识为 `metaontic-ai`，展示名为 MetaOntic AI，仅收集 `METAONTIC_API_KEY`。Expert 不强制依赖 Connector，因此文章写作和图片提示词不需要配置密钥；实际生图需要在会话中启用 Connector 提供的工具。

Connector 的 `mcp.json` 通过 `npx -y metaontic-media-mcp@<统一版本>` 启动独立 npm 包。包入口是 Node.js 22 ESM stdio MCP Server，普通日志只写 stderr。未配置密钥时仍可 initialize 和 tools/list；工具调用阶段才按需检查凭证。公共工具、图片业务和 SDK 由 MCP 应用复用，不在 WorkBuddy Connector 重复实现。

本地验收通过 Connector ZIP 对照配置，并使用本地 tgz 经 npx 启动真实子进程、通过官方 MCP Client 执行 initialize、tools/list 和 tools/call。该验证不代表公开 npm 下载或真实 WorkBuddy 客户端已验证。
