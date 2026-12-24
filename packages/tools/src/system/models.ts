import { z } from 'zod/v4'
import type { ToolDefinition } from '@metaontic/media-contracts'
import {
  listModels,
  modelPreferences,
  setModelPreference,
  videoModelPreferences,
  setVideoModelPreference,
} from '@metaontic/media-core'
import { modelName } from '../image/schema.js'
const list = z.strictObject({
  checkAvailability: z
    .boolean()
    .optional()
    .describe('仅用户要求核实账户时传 true。只请求模型列表，不验证付费调用。'),
  type: z
    .enum(['image', 'video', 'text'])
    .optional()
    .describe('默认图片模型；video 查询视频模型；text 当前未提供媒体模型。'),
  operation: z
    .enum(['generate', 'edit', 'text-to-video', 'image-to-video'])
    .optional()
    .describe('按图片生成/编辑或文生视频/首帧图生视频筛选。'),
})
const set = z
  .strictObject({
    imageModel: modelName
      .nullable()
      .optional()
      .describe(
        '明确要求长期使用的图片模型展示名、别名或完整 ID。传 null 恢复系统默认。',
      ),
    videoModel: z
      .string()
      .trim()
      .min(1)
      .max(128)
      .nullable()
      .optional()
      .describe(
        '长期使用的视频模型展示名、别名或 ID；null 恢复默认。每次仅设置一个类型。',
      ),
  })
  .refine((v) => (v.imageModel !== undefined) !== (v.videoModel !== undefined))
const get = z.strictObject({ type: z.enum(['image', 'video']).optional() })
export const modelTools = [
  {
    name: 'media_model_list',
    description:
      '免费查询本地支持的模型、操作、适配能力和默认模型。默认离线；指定 checkAvailability 时查询账户可见性，不能证明调用权限。',
    inputSchema: list,
    async execute(input, ctx) {
      const { type, operation, checkAvailability } = list.parse(input)
      const local = await listModels(ctx.preferences, type, operation)
      if (!checkAvailability) return local
      const result = ctx.config.configured
        ? await ctx.testConnection?.().catch(() => undefined)
        : undefined
      const ids =
        result?.success && Array.isArray(result.models)
          ? new Set(result.models)
          : undefined
      return {
        ...local,
        availabilityStatus: ids
          ? 'checked'
          : !ctx.config.configured
            ? 'CONFIG_MISSING'
            : (result?.code ?? 'SERVICE_UNAVAILABLE'),
        models: local.models.map((m) => ({
          ...m,
          accountVisibility: !ids
            ? 'unverified'
            : ids.has(m.id)
              ? 'visible'
              : 'not_listed',
          invocationVerified: false,
        })),
      }
    },
  },
  {
    name: 'media_preferences_get',
    description:
      '免费读取图片（默认）或视频模型的系统默认、用户默认、生效型号和配置来源。不调用模型。',
    inputSchema: get,
    execute(input, ctx) {
      return get.parse(input).type === 'video'
        ? videoModelPreferences(ctx.preferences)
        : modelPreferences(ctx.preferences)
    },
  },
  {
    name: 'media_preferences_set',
    description:
      '仅在用户明确要求长期设置或重置时保存一个图片或视频默认模型。不生成媒体、不修改凭证。仅本次使用请传生成工具 model。',
    inputSchema: set,
    execute(input, ctx) {
      const args = set.parse(input)
      return args.videoModel !== undefined
        ? setVideoModelPreference(ctx.preferences, args.videoModel)
        : setModelPreference(ctx.preferences, args.imageModel!)
    },
  },
] satisfies ToolDefinition[]
