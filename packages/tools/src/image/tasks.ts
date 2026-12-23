import { z } from 'zod/v4'
import { submitImageTask, getImageTask } from '@metaontic/media-core'
import type { ToolDefinition } from '@metaontic/media-contracts'
import { imageSchema, editSchema } from './schema.js'

const submitSchema = z.strictObject({
  stage: z.enum(['preview', 'final']),
  requestId: z
    .string()
    .uuid()
    .optional()
    .describe(
      '预览任务的调用方幂等 UUID。新任务使用新 UUID，重连或重试始终使用原 UUID 与相同输入。高清由 previewTaskId 唯一标识。',
    ),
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
      '异步提交图片任务，返回本地 taskId、状态及阶段。预览建议由调用方预分配 requestId（UUID），相同授权与输入复用同一 ID，重启或响应丢失不另行提交。先 stage=preview 生成 1K 原生图及最长边 768px 的预览，费用须授权。先确认预览构图，再单独确认是否付费生成 2K 高清；两次明确确认后才可 stage=final，传 previewTaskId、compositionConfirmed=true、highResolutionConfirmed=true，沿用已确认预览和模型。提交后调用 image_task_get 查询同一 taskId，禁止自动重复提交。仅适用于模型任务，本地尺寸压缩仍用 image_edit。文章替图在素材成功后用 article_image_replace。',
    inputSchema: submitSchema,
    execute(input, ctx) {
      return submitImageTask(submitSchema.parse(input), ctx)
    },
  },
  {
    name: 'image_task_get',
    description:
      '查询已提交的图片任务一次，不重新提交、不收费。running 且 retryable=true 时按 retryAfterMs 查询同一 taskId；retryable=false 先核对连接或存储。succeeded 才返回已保存图片及预览块；failed 是明确失败，unknown 是提交或旧任务状态不明，须停止自动提交并核对原任务。phase 区分查询、取件、本地保存与成功；图片已保存不代表宿主已展示。',
    inputSchema: getSchema,
    execute(input, ctx) {
      return getImageTask(getSchema.parse(input).taskId, ctx)
    },
  },
] satisfies ToolDefinition[]
