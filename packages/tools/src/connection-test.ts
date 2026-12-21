import { z } from 'zod/v4'
import type { ToolDefinition } from '@metaontic/media-contracts'

export const connectionTest = Object.freeze({
  name: 'media_connection_test',
  description:
    '通过查询模型列表验证 MetaOntic AI API Key 和服务连通性，不验证图片生成权限',
  inputSchema: z.object({}).strict(),
  async execute(_input, context) {
    if (!context.config.configured)
      return {
        success: false,
        code: 'CONFIG_MISSING',
        message: '未配置 API Key',
      }
    if (!context.testConnection)
      return {
        success: false,
        code: 'SERVICE_UNAVAILABLE',
        message: '连接测试不可用',
      }
    return context.testConnection()
  },
} satisfies ToolDefinition<Record<string, never>>)
