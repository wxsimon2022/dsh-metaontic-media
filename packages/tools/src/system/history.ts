import { z } from 'zod/v4'
import { historyList, historyItem, favoriteItem } from '@metaontic/media-core'
import type { ToolDefinition } from '@metaontic/media-contracts'
const list = z.strictObject({
  type: z
    .enum(['image', 'article', 'video'])
    .optional()
    .describe('按图片、文章或视频筛选。'),
  taskStatus: z
    .enum(['running', 'unknown', 'failed', 'cancelled', 'succeeded'])
    .optional()
    .describe('只筛选视频本地已记录状态；不访问渠道。'),
  favorite: z.boolean().optional().describe('按收藏状态过滤。'),
  page: z
    .number()
    .int()
    .min(1)
    .max(1000000)
    .optional()
    .describe('页码，从 1 开始。'),
  pageSize: z
    .number()
    .int()
    .min(1)
    .max(50)
    .optional()
    .describe('每页条数，默认 10。'),
  from: z
    .string()
    .regex(
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/,
    )
    .optional()
    .describe('含起点的 ISO 时间，带时区。'),
  to: z
    .string()
    .regex(
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/,
    )
    .optional()
    .describe('不含终点的 ISO 时间，带时区。'),
})
const search = list.extend({
  query: z
    .string()
    .trim()
    .min(1)
    .max(100)
    .describe('标题、收藏标签、模型名或作品编号关键词。'),
})
const get = z.strictObject({
  assetId: z.string().uuid().describe('列表返回的作品 assetId。'),
})
const favorite = get.extend({
  favorite: z.boolean().describe('true 收藏，false 取消。'),
  label: z
    .string()
    .trim()
    .min(1)
    .max(80)
    .optional()
    .describe('用户指定的本地作品标签。'),
})
export const historyTools = [
  {
    name: 'media_history_list',
    description:
      '分页查看作品当前版本及当前视频账户的任务记录（含未完成），按创建时间倒序；不访问渠道。',
    inputSchema: list,
    execute(input, ctx) {
      return historyList(ctx, list.parse(input))
    },
  },
  {
    name: 'media_history_search',
    description: '按标题、标签、模型或作品编号搜索本地作品，不读取聊天记录。',
    inputSchema: search,
    execute(input, ctx) {
      return historyList(ctx, search.parse(input))
    },
  },
  {
    name: 'media_history_get',
    description:
      '读取作品摘要和当前版本。图片返回 editSource，可直接用作 image_edit 的第一张参考图。文章返回 articleId，视频返回 taskId 和本地状态；实际状态用 video_task_get，成片用 video_deliver。',
    inputSchema: get,
    execute(input, ctx) {
      return historyItem(ctx, get.parse(input).assetId)
    },
  },
  {
    name: 'media_history_favorite',
    description: '用户明确要求时收藏或取消收藏本地作品，可附标签，不切换版本。',
    inputSchema: favorite,
    execute(input, ctx) {
      const { assetId, ...mark } = favorite.parse(input)
      return favoriteItem(ctx, assetId, mark)
    },
  },
] satisfies ToolDefinition[]
