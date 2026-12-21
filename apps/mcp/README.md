# metaontic-media-mcp

MetaOntic AI 的独立 MCP Server，通过 stdio 提供 `media_health_check`、`media_connection_test` 和 `image_generate`。

## 使用

```sh
npx -y metaontic-media-mcp
```

设置 `METAONTIC_API_KEY` 后可以使用连接测试和图片生成。没有配置密钥时服务仍会启动并提供工具发现；需要凭证的工具会返回结构化错误。图片请求可能产生服务费用。

服务使用 Node.js 22 或更高版本。普通日志写入 stderr，stdout 仅用于 MCP 协议。

项目当前许可证为 `UNLICENSED`。
