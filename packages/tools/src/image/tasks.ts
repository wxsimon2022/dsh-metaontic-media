import { z } from 'zod/v4'
import { submitImageTask, getImageTask } from '@metaontic/media-core'
import type { ToolDefinition } from '@metaontic/media-contracts'
import { imageSchema, editSchema } from './schema.js'

const submitSchema = z.strictObject({
  stage: z.enum(['preview', 'final']),
  input: z.union([imageSchema, editSchema]),
  previewTaskId: z.string().uuid().optional(),
  compositionConfirmed: z.boolean().optional(),
  highResolutionConfirmed: z.boolean().optional(),
})
const getSchema = z.strictObject({ taskId: z.string().uuid() })
export const imageTaskTools = [
  {
    name: 'image_task_submit',
    description:
      '异步提交图片任务，仅返回本地 taskId 与状态。先 stage=preview 生成 1K 原生图及最长边 768px 的预览，费用须授权。先确认预览构图，再单独确认是否付费生成 2K 高清；两次明确确认后才可 stage=final，传 previewTaskId、compositionConfirmed=true、highResolutionConfirmed=true，沿用已确认预览和模型。提交后调用 image_task_get 查询同一 taskId，禁止自动重复提交。仅适用于模型任务，本地尺寸压缩仍用 image_edit。文章替图在素材成功后用 article_image_replace。',
    inputSchema: submitSchema,
    execute(input, ctx) {
      return submitImageTask(submitSchema.parse(input), ctx)
    },
  },
  {
    name: 'image_task_get',
    description:
      '查询已提交的图片任务一次，不重新提交、不收费。running 时按 retryAfterMs 等待后再次查询同一 taskId；succeeded 才返回已保存图片及预览块，failed 则停止。查询失败不代表生成失败，保留原 taskId 后续查询。',
    inputSchema: getSchema,
    execute(input, ctx) {
      return getImageTask(getSchema.parse(input).taskId, ctx)
    },
  },
] satisfies ToolDefinition[]
