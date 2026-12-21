# Claude Code

**状态：** 命令形状依据 Claude Code 官方 CLI 文档；本项目未在 Claude Code 客户端中进行真实宿主验证。

官方文档：[MCP in Claude Code](https://code.claude.com/docs/en/mcp)。本地 stdio 服务器使用 `claude mcp add <name> --env KEY=value -- command args...`。将密钥从本机安全环境变量带入命令，避免直接把实际值写进 shell history：

```sh
claude mcp add --transport stdio \
  --env METAONTIC_API_KEY="$METAONTIC_API_KEY" \
  --env METAONTIC_OUTPUT_DIR="$HOME/MetaOntic Media" \
  metaontic-media -- npx -y metaontic-media-mcp@1.0.5
```

命令成功后运行 `claude mcp get metaontic-media` 或在 Claude Code 中运行 `/mcp` 查看连接状态。Claude Code 的环境变量参数将值保存在其 MCP 配置中；使用前应按本机策略保护该配置文件。若客户端版本不支持 shell 环境变量插值，可在受保护的终端中添加，或使用本地安全 wrapper。
