# MetaOntic Media MCP 接入

MetaOntic Media MCP 是独立的 stdio MCP Server。它不加载 Expert/Skill 提示词，不依赖 DSH 或 WorkBuddy SDK；通过公共 ToolRegistry、Core、SDK 和 MetaOntic AI API 工作。默认执行 `npx -y metaontic-media-mcp`，运行要求 Node.js 22+。

## 文档

- [快速开始](quickstart.md)
- [工具及参数](tools.md)
- [鉴权与本地文件](authentication.md)
- [错误码](errors.md)
- 客户端配置：[WorkBuddy](clients/workbuddy.md)、[Claude Code](clients/claude-code.md)、[Claude Desktop](clients/claude-desktop.md)、[Cursor](clients/cursor.md)、[Codex](clients/codex.md)

## 验证状态

此仓库对 MCP stdio 协议、npm tgz 和 npx 本地启动有自动化验证。客户端文档链接到各产品官方说明，并提供按其配置格式编写的接入例子。除项目实际记录的测试外，不据此宣称这些客户端已完成真实宿主验证。请查看每份客户端文档的状态标记。

服务只在调用需要模型服务的工具时访问 `https://ai.bileego.com/v1`。启动、initialize、tools/list、健康检查不调用模型 API。实际图片生成可能产生服务费用。
