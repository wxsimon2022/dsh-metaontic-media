import { z } from 'zod/v4'
import type { ToolDefinition } from '@metaontic/media-contracts'
export const healthCheck = Object.freeze({
  name: 'media_health_check',
  description:
    '检查 MCP 服务运行平台、版本、Runtime 状态以及 METAONTIC_API_KEY 是否已配置。本工具只读取本地配置，不发送网络请求，也不验证密钥有效性，不产生模型服务费用。无需输入参数。返回 platform、version、status、runtimeStatus、configured。',
  inputSchema: z.object({}).strict(),
  execute(_input, { platform, status, config }) {
    return {
      platform: platform.id,
      version: platform.version,
      status,
      runtimeStatus: status,
      configured: config.configured,
    }
  },
} satisfies ToolDefinition<Record<string, never>>)
