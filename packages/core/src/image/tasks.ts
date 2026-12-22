import type {
  ImageEditInput,
  ImageGenerateInput,
  ImageGenerateResult,
  ImageTaskHandle,
  ToolContext,
} from '@metaontic/media-contracts'
import { MediaError, toMediaError } from '@metaontic/media-shared'
import { ImageService, type ImageCompletion } from './index.js'

export interface ImageTaskInput {
  stage: 'preview' | 'final'
  input: ImageGenerateInput | ImageEditInput
  previewTaskId?: string
  compositionConfirmed?: boolean
  highResolutionConfirmed?: boolean
}
type Submission = {
  stage: ImageTaskInput['stage']
  handle: ImageTaskHandle
  completion: ImageCompletion
}
type TaskResult =
  | {
      taskId: string
      stage: Submission['stage']
      status: 'running' | 'failed'
      warning?: string
      retryAfterMs?: number
    }
  | ({
      taskId: string
      stage: Submission['stage']
      status: 'succeeded'
    } & ImageGenerateResult)
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const path = (id: string, name: string) => {
  if (!uuid.test(id)) throw new MediaError('INVALID_ARGUMENT')
  return 'image-tasks/' + id + '/' + name + '.json'
}
async function read<T>(
  ctx: ToolContext,
  id: string,
  name: string,
): Promise<T | undefined> {
  const bytes = await ctx.storage.read(path(id, name))
  return bytes ? (JSON.parse(new TextDecoder().decode(bytes)) as T) : undefined
}
const write = (ctx: ToolContext, id: string, name: string, data: unknown) =>
  ctx.storage.write(
    path(id, name),
    new TextEncoder().encode(JSON.stringify(data)),
  )
const service = (ctx: ToolContext) =>
  new ImageService(ctx.imageClient, ctx.storage, ctx.assets, ctx.preferences)
const running = (
  taskId: string,
  stage: Submission['stage'],
  warning?: string,
): TaskResult => ({
  taskId,
  stage,
  status: 'running',
  retryAfterMs: 3000,
  ...(warning ? { warning } : {}),
})
// 本地预览成品最长边固定不超过 768px，原生 1K 文件由共享完成流程保留。
function previewDimensions(completion: ImageCompletion) {
  let width: number, height: number
  if (completion.target) ({ width, height } = completion.target)
  else [width, height] = completion.aspectRatio.split(':').map(Number)
  const ratio = 768 / Math.max(width, height)
  return {
    width: Math.max(1, Math.round(width * ratio)),
    height: Math.max(1, Math.round(height * ratio)),
  }
}
const active = new WeakMap<ToolContext['storage'], Set<string>>()
function locks(ctx: ToolContext) {
  let set = active.get(ctx.storage)
  if (!set) {
    set = new Set()
    active.set(ctx.storage, set)
  }
  return set
}

export async function submitImageTask(
  request: ImageTaskInput,
  ctx: ToolContext,
) {
  const startedAt = Date.now()
  const client = ctx.imageClient
  if (!client?.submit || !client.query)
    throw new MediaError('IMAGE_UNSUPPORTED')
  const { stage } = request
  let input: ImageGenerateInput | ImageEditInput
  if (stage === 'final') {
    if (
      !request.previewTaskId ||
      request.compositionConfirmed !== true ||
      request.highResolutionConfirmed !== true ||
      'images' in request.input ||
      request.input.replace
    )
      throw new MediaError('INVALID_ARGUMENT')
    const prior = await read<TaskResult>(ctx, request.previewTaskId, 'result')
    const submitted = await read<Submission>(
      ctx,
      request.previewTaskId,
      'submission',
    )
    if (
      prior?.status !== 'succeeded' ||
      prior.stage !== 'preview' ||
      !submitted ||
      !prior.images[0] ||
      Math.max(prior.images[0].width, prior.images[0].height) > 768
    )
      throw new MediaError('INVALID_ARGUMENT')
    // 高清制作必须沿用确认过的素材与模型；额外尺寸以用户确认的参数为准。
    const { size, width, height, aspectRatio, prompt, fit, purpose } =
      request.input
    const existing = await read<{ taskId: string }>(
      ctx,
      request.previewTaskId,
      'final',
    )
    if (existing) {
      const result = await read<TaskResult>(ctx, existing.taskId, 'result')
      if (result)
        return {
          taskId: existing.taskId,
          stage: 'final' as const,
          status: result.status,
        }
      if (await read<Submission>(ctx, existing.taskId, 'submission'))
        return running(existing.taskId, 'final')
      throw new MediaError('IMAGE_UNKNOWN')
    }
    if (
      (request.input.model && request.input.model !== prior.model) ||
      (aspectRatio &&
        aspectRatio !== 'auto' &&
        aspectRatio !== prior.aspectRatio)
    )
      throw new MediaError('INVALID_ARGUMENT')
    const exact =
      size ?? (width || height ? undefined : submitted.completion.input.size)
    input = {
      prompt,
      fit: fit ?? submitted.completion.input.fit,
      purpose: purpose ?? prior.purpose,
      model: prior.model,
      resolution: '2K',
      size: exact,
      width,
      height,
      aspectRatio:
        (aspectRatio === 'auto' ? undefined : aspectRatio) ??
        (exact || width || height ? undefined : prior.aspectRatio),
      images: [
        {
          assetId: prior.images[0].assetId,
          versionId: prior.images[0].versionId,
        },
      ],
      mode: 'edit',
    }
  } else {
    if (
      request.previewTaskId ||
      request.compositionConfirmed ||
      request.highResolutionConfirmed
    )
      throw new MediaError('INVALID_ARGUMENT')
    input = { ...request.input, quality: undefined, resolution: '1K' }
  }
  const { request: upstream, completion } =
    await service(ctx).prepareTask(input)
  // 参考图预处理可能较慢；不能在宿主即将超时后才发起计费请求。
  if (Date.now() - startedAt > 12_000)
    throw new MediaError('IMAGE_REFERENCE_FAILED')
  if (stage === 'preview') completion.target = previewDimensions(completion)
  const taskId = crypto.randomUUID()
  // 先验证本地可写，再发起唯一一次付费 POST。高清阶段按已确认的预览唯一提交。
  await write(ctx, taskId, 'started', { stage })
  if (stage === 'final') {
    const key = 'final:' + request.previewTaskId!
    const set = locks(ctx)
    if (set.has(key)) throw new MediaError('IMAGE_BUSY')
    set.add(key)
    try {
      if (await read(ctx, request.previewTaskId!, 'final'))
        throw new MediaError('IMAGE_BUSY')
      await write(ctx, request.previewTaskId!, 'final', { taskId })
    } catch (error) {
      throw toMediaError(error, 'IMAGE_BUSY')
    } finally {
      set.delete(key)
    }
  }
  const handle = await client.submit(upstream)
  try {
    await write(ctx, taskId, 'submission', {
      stage,
      handle,
      completion,
    } satisfies Submission)
  } catch {
    throw new MediaError('IMAGE_UNKNOWN')
  }
  return running(taskId, stage)
}

export async function getImageTask(
  taskId: string,
  ctx: ToolContext,
): Promise<TaskResult> {
  const previous = await read<TaskResult>(ctx, taskId, 'result')
  if (previous) return previous
  const record = await read<Submission>(ctx, taskId, 'submission')
  if (!record || !ctx.imageClient?.query) throw new MediaError('IMAGE_UNKNOWN')
  const set = locks(ctx)
  if (set.has(taskId)) return running(taskId, record.stage)
  set.add(taskId)
  let locked = false
  try {
    // 文件存储的独占写避免多个 MCP 进程同时收取为重复版本。
    if (await ctx.storage.exists(path(taskId, 'collect')))
      return running(
        taskId,
        record.stage,
        '已有取件正在处理；若持续无法完成，请核对原任务，不要重新生图。',
      )
    try {
      await write(ctx, taskId, 'collect', {
        createdAt: new Date().toISOString(),
      })
      locked = true
    } catch {
      if (await ctx.storage.exists(path(taskId, 'collect')))
        return running(taskId, record.stage)
      throw new MediaError('IMAGE_SAVE_FAILED')
    }
    const cached = await read<TaskResult>(ctx, taskId, 'result')
    if (cached) return cached
    const task = await ctx.imageClient.query(record.handle)
    if (task.status === 'running') return running(taskId, record.stage)
    if (task.status === 'failed') {
      const result: TaskResult = {
        taskId,
        stage: record.stage,
        status: 'failed',
        warning: '渠道任务失败或取消，不会自动重新提交。',
      }
      await write(ctx, taskId, 'result', result)
      return result
    }
    if (task.status !== 'succeeded') throw new MediaError('IMAGE_UNKNOWN')
    const output = await service(ctx).complete(task.bytes, record.completion)
    const result: TaskResult = {
      ...output,
      taskId,
      stage: record.stage,
      status: 'succeeded',
    }
    await write(ctx, taskId, 'result', result)
    return result
  } catch (error) {
    throw toMediaError(error, 'IMAGE_UNKNOWN')
  } finally {
    try {
      if (locked) await ctx.storage.remove(path(taskId, 'collect'))
    } finally {
      set.delete(taskId)
    }
  }
}
