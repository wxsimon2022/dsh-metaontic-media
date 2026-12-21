import { z } from 'zod/v4'
import type { ToolDefinition } from '@metaontic/media-contracts'

export const connectionTest = Object.freeze({
  name: 'media_connection_test',
  description:
    '通过 GET /models 检查 MetaOntic AI 服务连通性及 API Key 鉴权状态；不会调用图片生成，不验证图片生成权限，也不产生图片生成费用。无需输入参数。返回结构化 success、code、message、可选 httpStatus 和 models。缺少 API Key 时返回 CONFIG_MISSING。',
  inputSchema: z.object({}).strict(),
  async execute(_input, context) {
    if (!context.config.configured)
      return {
        success: false,
        code: 'CONFIG_MISSING',
        message:
          '请配置 METAONTIC_API_KEY 环境变量，并在 https://ai.bileego.com/sign-up?aff=SuxW 获取 API Key。',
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
