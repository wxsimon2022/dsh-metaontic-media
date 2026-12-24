import { z } from 'zod/v4'
import type { ToolDefinition } from '@metaontic/media-contracts'

export const connectionTest = Object.freeze({
  name: 'media_connection_test',
  description:
    '检查 MetaOntic AI 服务连通性及 API Key 是否可访问模型列表接口（GET /models）。仅在用户主动要求测试连接、验证配置或排查服务异常时调用；不生成图片，也不代表账户具有所有模型的调用权限。默认检查图片账户，type=video 检查视频账户。返回结构化 success、code、message、可选 httpStatus 和 models；凭证缺失返回 CONFIG_MISSING。',
  inputSchema: z
    .object({
      type: z
        .enum(['image', 'video'])
        .optional()
        .describe('默认 image；video 检查视频凭证。'),
    })
    .strict(),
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
} satisfies ToolDefinition<{ type?: 'image' | 'video' }>)
