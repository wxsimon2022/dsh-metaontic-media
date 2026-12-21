# Codex

**状态：** `config.toml` 结构依据 OpenAI 官方 Codex MCP 文档；本项目未在独立 Codex MCP 客户端配置中进行真实宿主验证。

官方文档：[Codex MCP](https://developers.openai.com/codex/mcp)。Codex CLI 和 IDE 扩展共用 `~/.codex/config.toml`。配置为 stdio 子进程：

```toml
[mcp_servers.metaontic_media]
command = "npx"
args = ["-y", "metaontic-media-mcp@1.0.5"]
env_vars = ["METAONTIC_API_KEY", "METAONTIC_OUTPUT_DIR"]
```

在启动 Codex 的用户环境中设置 `METAONTIC_API_KEY`，并可选设置绝对路径 `METAONTIC_OUTPUT_DIR`。Codex 的 `env_vars` 声明允许向 stdio MCP server 传递的进程环境变量名；不要将密钥作为 TOML 明文 `env` 值写入项目配置。保存后用 `codex mcp list` 查看配置，再在会话中调用 `media_health_check`。若本机 Codex 版本对环境变量 allowlist 的行为不同，请以官方当前配置参考为准。
