import { z } from 'zod/v4'
import type { ToolDefinition } from '@metaontic/media-contracts'
import {
  submitVideoTask,
  getVideoTask,
  deliverVideoTask,
} from '@metaontic/media-core'
import { videoProfile } from '@metaontic/media-shared'

const reference = z.union([
  z.strictObject({ assetId: z.string().uuid(), versionId: z.string().uuid() }),
  z.strictObject({ localPath: z.string().trim().min(1).max(1024) }),
  z.strictObject({
    url: z
      .url()
      .max(4096)
      .regex(/^https:\/\//i),
  }),
])
const submit = z.strictObject({
  requestId: z
    .string()
    .uuid()
    .describe(
      '本次授权的幂等 UUID；响应丢失只查询或复用相同 ID 和参数，不能自动换 ID。',
    ),
  confirmed: z
    .literal(true)
    .describe(
      '仅用户确认或委托方案并授权本次生成、费用及必要上传，或明确委托宿主确证隔离无扣费且无未授权上传的沙箱任务时传 true。',
    ),
  model: z
    .enum(videoProfile.models)
    .describe(
      '本次确认或委托选定的 Seedance 2.0 模型；通过 media_preferences_get(type=video) 获取推荐默认值，按授权范围传完整 ID。',
    ),
  prompt: z
    .string()
    .trim()
    .min(1)
    .max(videoProfile.prompt)
    .describe(
      '已确认或委托设计的镜头、动作、场景、视觉风格与时序；有声音时明确对白和环境声。',
    ),
  aspectRatio: z.enum(videoProfile.ratios),
  resolution: z.enum(videoProfile.resolutions),
  duration: z
    .number()
    .int()
    .min(videoProfile.minDuration)
    .max(videoProfile.maxDuration)
    .describe('单段秒数。'),
  generateAudio: z
    .boolean()
    .describe('是否请求视频原生声音，仅在明确确认时开启；不是独立音频创作。'),
  firstFrame: reference
    .optional()
    .describe(
      '可选已授权首帧：指定图片素材和版本、允许导入的本地图片或公网 HTTPS 图片直链。不得猜测或擅自选择。',
    ),
})
const get = z.strictObject({ taskId: z.string().uuid() })
export const videoTools = [
  {
    name: 'video_task_submit',
    description:
      '异步提交单段 Seedance 文生视频或首帧图生视频。按 confirmed 的授权条件执行，补齐授权后无需重复确认，遵守宿主审批。返回本地 taskId；禁止自动重复计费。只写脚本或提示词时不使用。',
    inputSchema: submit,
    execute(input, ctx) {
      return submitVideoTask(submit.parse(input), ctx)
    },
  },
  {
    name: 'video_task_get',
    description:
      '免费查询同一视频任务一次；按 retryAfterMs 查询原 taskId；拒绝、过期、取消和失败均为终止状态。unknown、retryable=false 时停止自动查询并核对；不得再次提交。succeeded 且 video 存在才代表有效 MP4 已保存，不代表已展示。',
    inputSchema: get,
    execute(input, ctx) {
      return getVideoTask(get.parse(input).taskId, ctx)
    },
  },
  {
    name: 'video_deliver',
    description:
      '免费准备已成功保存的视频 MP4 文件，按 taskId 取回，不发起模型请求或重新生成。仅真实文件准备后由宿主展示；unavailable 表示当前宿主不能交付。',
    inputSchema: get,
    execute(input, ctx) {
      return deliverVideoTask(get.parse(input).taskId, ctx)
    },
  },
] satisfies ToolDefinition[]
