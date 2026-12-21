# Claude Desktop

**状态：** 按 Claude Desktop 官方本地 MCP 配置方式编写；本项目未在 Claude Desktop 客户端中进行真实宿主验证。

官方文档：[Connect to local MCP servers](https://modelcontextprotocol.io/docs/develop/connect-local-servers) 与 [Claude Help Center](https://support.claude.com/en/articles/10949351-getting-started-with-local-mcp-servers)。在 Developer 设置中打开 MCP 配置，添加本地 stdio server：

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

Windows 和 Linux 请将输出目录替换成绝对路径。配置文件中的 `env` 值是实际进程环境值，不要原样保留示例文本；该文件可能以明文保存密钥，应限制本机文件权限。保存后完整退出并重启 Claude Desktop，再到开发者界面检查连接及工具。
