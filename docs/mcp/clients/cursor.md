# Cursor

**状态：** 本地配置格式依据 Cursor 官方 MCP 指南；本项目未在 Cursor 客户端中进行真实宿主验证。

官方指南：[MCP for coding agents](https://cursor.com/guides/coding-agent-mcp)。项目级配置位置为 `.cursor/mcp.json`；用户级配置可放在 `~/.cursor/mcp.json`。Cursor 文档示例使用 `mcpServers`、`command`、`args` 和 `env`：

```json
{
  "mcpServers": {
    "metaontic-media": {
      "command": "npx",
      "args": ["-y", "metaontic-media-mcp@1.0.5"],
      "env": {
        "METAONTIC_API_KEY": "在本机受保护的配置中填写",
        "METAONTIC_OUTPUT_DIR": "/Users/your-name/MetaOntic Media"
      }
    }
  }
}
```

不要把含密钥的配置提交到仓库。`env` 中的值由 Cursor 作为子进程环境传递；密钥保护和变量插值语法按当前 Cursor 版本文档为准。改配置后重新加载/重启 Cursor，再从 MCP 设置检查连接状态。
