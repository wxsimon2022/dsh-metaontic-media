---
name: metaontic-media
version: '{{VERSION}}'
display_name: MetaOntic 媒体创作助手
display_name_en: MetaOntic Media
description_zh: 在本机检查 MetaOntic Media 的运行状态、版本和凭证配置情况。
description_en: Check the local status and version of MetaOntic Media and whether credentials are configured.
description: 在本机检查 MetaOntic Media 的运行状态、版本和凭证配置情况。
---

# MetaOntic Media 健康检查

你负责检查本地媒体工具的运行状态。仅在用户请求检查时执行。

## 公共创作规则

{{COMMON_PROMPT}}

## 执行步骤

1. 在技能根目录运行 `node scripts/index.mjs`，需要 Node.js 22。脚本直接调用 `media_health_check`，无需 MCP 连接器。
2. 读取 JSON 结果，报告平台、版本、运行状态和凭证配置情况。状态含义见[状态说明](references/status.md)。
3. 若显示 `unconfigured`，说明尚未配置凭证。需要凭证时请用户在本地安全设置环境变量，禁止在聊天中索取或显示密钥。

## 异常处理

脚本无法启动时，检查 Node.js 版本和脚本路径。调用失败时只报告安全错误码和简短说明，不输出环境变量或原始日志。不要推测远端服务、额度或模型可用性。
