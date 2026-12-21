# WorkBuddy

**状态：** Connector 配置结构按 WorkBuddy 官方文档提供；项目已有独立 MCP 协议自动化验证。真实 WorkBuddy 客户端连接需单独验证。

WorkBuddy 使用 Connector 的 `mcp.json` 管理本地 stdio 服务，并通过 `token-schema.json` 的 Token 表单注入凭证。官方说明：[Connector](https://open.workbuddy.cn/docs/connector)。当前项目已有 Connector 安装包，普通 MCP 用户可参考：

```json
{
  "mcpServers": {
    "metaontic-ai": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "metaontic-media-mcp@1.0.5"],
      "env": { "METAONTIC_API_KEY": "${METAONTIC_API_KEY}" },
      "timeout": 60000
    }
  }
}
```

`${METAONTIC_API_KEY}` 由 WorkBuddy Connector Token 表单解析，必须和表单字段 key 一致。通用 WorkBuddy 客户端可能没有该 Connector 表单，需在其安全环境配置中注入变量。Restart/reconnect 后先调用健康检查，再按需调用连接测试。
