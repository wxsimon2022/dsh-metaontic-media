import { z } from 'zod/v4'
import type { ToolDefinition } from '@metaontic/media-contracts'
export const healthCheck = Object.freeze({
  name: 'media_health_check',
  description: '检查当前运行状态和配置完整性',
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
