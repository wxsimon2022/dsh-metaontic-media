import type {
  ImageEditInput,
  ImageGenerateInput,
  ImageGenerateResult,
  ImageTaskHandle,
  ToolContext,
} from '@metaontic/media-contracts'
import {
  imageLimits,
  MediaError,
  toMediaError,
  type ErrorCode,
} from '@metaontic/media-shared'
import {
  ImageService,
  type ImageCompletion,
  type CompletionIdentity,
} from './index.js'
import { imageMetadata } from './metadata.js'
import { validatePixels } from './resize.js'

export interface ImageTaskInput {
  stage: 'preview' | 'final'
  input: ImageGenerateInput | ImageEditInput
  requestId?: string
  previewTaskId?: string
  compositionConfirmed?: boolean
  highResolutionConfirmed?: boolean
}
type Submission = {
  stage: ImageTaskInput['stage']
  handle: ImageTaskHandle
  completion: ImageCompletion
}
type Phase =
  | 'submitting'
  | 'queued'
  | 'submission_unknown'
  | 'submission_rejected'
  | 'query_failed'
  | 'artifact_unavailable'
  | 'save_failed'
  | 'provider_failed'
  | 'saved'
  | 'legacy_recovery_blocked'
type TaskState = {
  taskId: string
  stage: Submission['stage']
  status: 'running' | 'failed' | 'unknown'
  phase?: Phase
  warning?: string
  retryAfterMs?: number
  retryable?: boolean
  errorCode?: ErrorCode
}
type TaskResult =
  | TaskState
  | ({
      taskId: string
      stage: Submission['stage']
      status: 'succeeded'
      phase?: 'saved'
    } & ImageGenerateResult)
type Started = {
  stage: Submission['stage']
  schemaVersion?: 2
  fingerprint?: string
  createdAt?: number
}
type FinalReservation = {
  taskId: string
  createdAt?: number
  fingerprint?: string
}
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const path = (id: string, name: string) => {
  if (!uuid.test(id)) throw new MediaError('INVALID_ARGUMENT')
  return 'image-tasks/' + id.toLowerCase() + '/' + name
}
async function read<T>(
  ctx: ToolContext,
  id: string,
  name: string,
): Promise<T | undefined> {
  const bytes = await ctx.storage.read(path(id, name + '.json'))
  return bytes ? (JSON.parse(new TextDecoder().decode(bytes)) as T) : undefined
}
async function create(
  ctx: ToolContext,
  id: string,
  name: string,
  data: unknown,
) {
  if (!ctx.storage.writeOnce) throw new MediaError('IMAGE_UNSUPPORTED')
  return ctx.storage.writeOnce(
    path(id, name + '.json'),
    new TextEncoder().encode(JSON.stringify(data)),
  )
}
async function hash(bytes: Uint8Array) {
  return new Uint8Array(
    await crypto.subtle.digest('SHA-256', new Uint8Array(bytes)),
  )
}
async function fingerprint(request: ImageTaskInput) {
  // 仅落盘摘要，绝不保存提示词或参考地址。排序避免对象键顺序导致同一次请求被误判。
  const serialized = JSON.stringify(request, (_, value) =>
    value && typeof value === 'object' && !Array.isArray(value)
      ? Object.fromEntries(
          Object.entries(value).sort(([a], [b]) => a.localeCompare(b)),
        )
      : value,
  )
  return Buffer.from(await hash(new TextEncoder().encode(serialized))).toString(
    'hex',
  )
}
async function stableId(taskId: string, role: string) {
  const bytes = (
    await hash(
      new TextEncoder().encode(
        'metaontic:image-task:v2:' + taskId.toLowerCase() + ':' + role,
      ),
    )
  ).slice(0, 16)
  bytes[6] = (bytes[6] & 15) | 64
  bytes[8] = (bytes[8] & 63) | 128
  const hex = Buffer.from(bytes).toString('hex')
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join('-')
}
async function identity(taskId: string): Promise<CompletionIdentity> {
  return {
    output: {
      assetId: await stableId(taskId, 'output-asset'),
      versionId: await stableId(taskId, 'output-version'),
    },
    raw: {
      assetId: await stableId(taskId, 'raw-asset'),
      versionId: await stableId(taskId, 'raw-version'),
    },
  }
}
const service = (ctx: ToolContext) =>
  new ImageService(ctx.imageClient, ctx.storage, ctx.assets, ctx.preferences)
const running = (
  taskId: string,
  stage: Submission['stage'],
  phase: Phase = 'queued',
  warning?: string,
  errorCode?: ErrorCode,
  retryable = true,
): TaskState => ({
  taskId,
  stage,
  status: 'running',
  phase,
  retryable,
  ...(retryable ? { retryAfterMs: 3000 } : {}),
  ...(warning ? { warning } : {}),
  ...(errorCode ? { errorCode } : {}),
})
const unknown = (
  taskId: string,
  stage: Submission['stage'],
  phase:
    'submission_unknown' | 'legacy_recovery_blocked' = 'submission_unknown',
): TaskState => ({
  taskId,
  stage,
  status: 'unknown',
  phase,
  retryable: false,
  errorCode: 'IMAGE_UNKNOWN',
  warning:
    phase === 'legacy_recovery_blocked'
      ? '旧版任务存在未完成的取件锁，无法证明此前是否已保存素材。保留任务并核对历史，不自动抢锁或重新生图。'
      : '没有可安全查询的渠道任务句柄，可能已提交。请核对服务端记录，禁止换请求编号或同步工具重提。',
})
async function submissionStatus(
  ctx: ToolContext,
  taskId: string,
  stage: Submission['stage'],
  reservedAt?: number,
): Promise<
  | TaskState
  | {
      taskId: string
      stage: Submission['stage']
      status: 'succeeded'
      phase: 'saved'
    }
> {
  const result = await read<TaskResult>(ctx, taskId, 'result')
  if (result)
    return result.status === 'succeeded'
      ? { taskId, stage, status: result.status, phase: 'saved' }
      : result
  if (await read<Submission>(ctx, taskId, 'submission'))
    return running(taskId, stage)
  const failure = await read<TaskState>(ctx, taskId, 'submission-error')
  if (failure) return failure
  const started = await read<Started>(ctx, taskId, 'started')
  const createdAt = started?.createdAt ?? reservedAt
  if (createdAt && Date.now() - createdAt < 60_000)
    return running(
      taskId,
      stage,
      'submitting',
      '正在等待原任务受理，不要重新提交。',
    )
  return unknown(taskId, stage)
}
async function existingFinal(
  ctx: ToolContext,
  reservation: FinalReservation,
  digest: string,
) {
  // 旧版关系没有摘要时，仅接受原 started 记录可证明的完全相同请求。
  // 无法证明时不能重新提交，也不能把旧高清图冒充本次修改结果。
  const started = await read<Started>(ctx, reservation.taskId, 'started')
  const fingerprint = reservation.fingerprint ?? started?.fingerprint
  if (
    fingerprint !== digest ||
    (started && (started.stage !== 'final' || started.fingerprint !== digest))
  )
    throw new MediaError('INVALID_ARGUMENT')
  return submissionStatus(
    ctx,
    reservation.taskId,
    'final',
    reservation.createdAt,
  )
}
async function commitResult(
  ctx: ToolContext,
  result: TaskResult,
): Promise<TaskResult> {
  if (await create(ctx, result.taskId, 'result', result)) return result
  const existing = await read<TaskResult>(ctx, result.taskId, 'result')
  if (!existing) throw new MediaError('IMAGE_SAVE_FAILED')
  return existing
}
async function readArtifact(ctx: ToolContext, taskId: string) {
  const file = await ctx.storage.read(path(taskId, 'artifact.bin'))
  if (!file) return undefined
  if (file.length <= 32 || file.length > imageLimits.referenceBytes + 32)
    throw new MediaError('IMAGE_INVALID')
  const bytes = file.subarray(32)
  if (!(await hash(bytes)).every((byte, index) => byte === file[index]))
    throw new MediaError('IMAGE_INVALID')
  return bytes
}
async function stageArtifact(
  ctx: ToolContext,
  taskId: string,
  bytes: Uint8Array,
) {
  const meta = imageMetadata(bytes)
  if (meta.extension !== 'webp') await validatePixels(bytes)
  const file = new Uint8Array(32 + bytes.length)
  file.set(await hash(bytes))
  file.set(bytes, 32)
  if (!ctx.storage.writeOnce) throw new MediaError('IMAGE_UNSUPPORTED')
  await ctx.storage.writeOnce(path(taskId, 'artifact.bin'), file)
  // 并发查询只使用第一个完整落盘的真实产物；后续不会生成另一套素材 ID。
  const stored = await readArtifact(ctx, taskId)
  if (!stored) throw new MediaError('IMAGE_SAVE_FAILED')
  return stored
}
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
export async function submitImageTask(
  request: ImageTaskInput,
  ctx: ToolContext,
) {
  const startedAt = Date.now()
  const client = ctx.imageClient
  if (!client?.submit || !client.query || !ctx.storage.writeOnce)
    throw new MediaError('IMAGE_UNSUPPORTED')
  const { stage } = request
  if (stage === 'final' && request.requestId)
    throw new MediaError('INVALID_ARGUMENT')
  const taskId =
    stage === 'preview'
      ? (request.requestId?.toLowerCase() ?? crypto.randomUUID())
      : await stableId(request.previewTaskId ?? '', 'final-task')
  const digest = await fingerprint({
    ...request,
    ...(request.requestId ? { requestId: taskId } : {}),
  })
  if (stage === 'preview' && request.requestId) {
    const existing = await read<Started>(ctx, taskId, 'started')
    if (existing) {
      if (existing.stage !== stage || existing.fingerprint !== digest)
        throw new MediaError('INVALID_ARGUMENT')
      return submissionStatus(ctx, taskId, stage)
    }
    // 旧记录没有幂等摘要，无法证明它是本次授权的任务。
    if (
      (await read(ctx, taskId, 'submission')) ||
      (await read(ctx, taskId, 'result'))
    )
      throw new MediaError('INVALID_ARGUMENT')
  }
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
    if (
      (request.input.model && request.input.model !== prior.model) ||
      (aspectRatio &&
        aspectRatio !== 'auto' &&
        aspectRatio !== prior.aspectRatio)
    )
      throw new MediaError('INVALID_ARGUMENT')
    const existing = await read<FinalReservation>(
      ctx,
      request.previewTaskId,
      'final',
    )
    if (existing) return existingFinal(ctx, existing, digest)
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
  if (Date.now() - startedAt > 12_000)
    throw new MediaError('IMAGE_REFERENCE_FAILED')
  if (stage === 'preview') completion.target = previewDimensions(completion)
  // 先独占登记高清关系，再独占登记本次请求；只有取得 started 的调用能执行一次 POST。
  if (stage === 'final') {
    const createdAt = Date.now()
    if (
      !(await create(ctx, request.previewTaskId!, 'final', {
        taskId,
        createdAt,
        fingerprint: digest,
      } satisfies FinalReservation))
    ) {
      const existing = await read<FinalReservation>(
        ctx,
        request.previewTaskId!,
        'final',
      )
      if (!existing) throw new MediaError('IMAGE_SAVE_FAILED')
      return existingFinal(ctx, existing, digest)
    }
  }
  if (
    !(await create(ctx, taskId, 'started', {
      stage,
      schemaVersion: 2,
      fingerprint: digest,
      createdAt: Date.now(),
    } satisfies Started))
  ) {
    const existing = await read<Started>(ctx, taskId, 'started')
    if (
      !existing ||
      existing.stage !== stage ||
      existing.fingerprint !== digest
    )
      throw new MediaError('INVALID_ARGUMENT')
    return submissionStatus(ctx, taskId, stage)
  }
  try {
    const handle = await client.submit(upstream)
    if (
      !(await create(ctx, taskId, 'submission', {
        stage,
        handle,
        completion,
      } satisfies Submission))
    )
      throw new MediaError('IMAGE_UNKNOWN')
    return running(taskId, stage)
  } catch (error) {
    const safe = toMediaError(error, 'IMAGE_UNKNOWN')
    const rejected = [
      'CONFIG_MISSING',
      'INVALID_CONFIG',
      'IMAGE_UNSUPPORTED',
      'IMAGE_AUTH',
      'IMAGE_EDIT_REJECTED',
    ].includes(safe.code)
    const failure: TaskState = rejected
      ? {
          taskId,
          stage,
          status: 'failed',
          phase: 'submission_rejected',
          retryable: false,
          errorCode: safe.code,
          warning: safe.message,
        }
      : { ...unknown(taskId, stage), errorCode: safe.code }
    // 即使提交句柄无法落盘，也保留预分配 ID 和不可重提的意图记录。
    try {
      if (await read<Submission>(ctx, taskId, 'submission'))
        return running(taskId, stage)
      await create(ctx, taskId, 'submission-error', failure)
    } catch {
      return unknown(taskId, stage)
    }
    return failure
  }
}

export async function getImageTask(
  id: string,
  ctx: ToolContext,
): Promise<TaskResult> {
  const taskId = id.toLowerCase()
  const previous = await read<TaskResult>(ctx, taskId, 'result')
  if (previous) return previous
  const started = await read<Started>(ctx, taskId, 'started')
  const record = await read<Submission>(ctx, taskId, 'submission')
  if (!record) {
    if (!started) throw new MediaError('IMAGE_UNKNOWN')
    const state = await submissionStatus(ctx, taskId, started.stage)
    // 仅当终态完整记录存在才交付图片。
    if (state.status === 'succeeded') {
      const cached = await read<TaskResult>(ctx, taskId, 'result')
      if (cached) return cached
      throw new MediaError('IMAGE_UNKNOWN')
    }
    return state
  }
  if (!ctx.storage.writeOnce || !ctx.imageClient?.query)
    throw new MediaError('IMAGE_UNSUPPORTED')
  // 旧实现可能已经保存随机版本后退出；不能盲目删除旧锁并重复创建素材。
  if (
    started?.schemaVersion !== 2 &&
    (await ctx.storage.exists(path(taskId, 'collect.json')))
  )
    return unknown(taskId, record.stage, 'legacy_recovery_blocked')
  const { stage } = record
  let bytes: Uint8Array | undefined
  try {
    await ctx.imageClient.verifyTaskAccount?.(record.handle)
    bytes = await readArtifact(ctx, taskId)
  } catch (error) {
    const safe = toMediaError(error, 'IMAGE_UNKNOWN')
    return running(
      taskId,
      stage,
      'query_failed',
      '无法核对原任务账户或本地产物，请检查连接与存储后继续查询同一任务。',
      safe.code,
      false,
    )
  }
  if (!bytes) {
    let task
    try {
      task = await ctx.imageClient.query(record.handle)
    } catch (error) {
      const safe = toMediaError(error, 'IMAGE_UNKNOWN')
      const phase =
        (error instanceof MediaError && error.details?.artifactPending) ||
        safe.code === 'IMAGE_INVALID'
          ? 'artifact_unavailable'
          : 'query_failed'
      return running(
        taskId,
        stage,
        phase,
        '查询或取件未完成，不代表生成失败。请继续查询同一任务，不重新提交。',
        safe.code,
        !['CONFIG_MISSING', 'IMAGE_AUTH', 'INVALID_CONFIG'].includes(safe.code),
      )
    }
    const cached = await read<TaskResult>(ctx, taskId, 'result')
    if (cached) return cached
    if (task.status === 'running') return running(taskId, stage)
    if (task.status === 'failed') {
      try {
        return await commitResult(ctx, {
          taskId,
          stage,
          status: 'failed',
          phase: 'provider_failed',
          retryable: false,
          errorCode: 'IMAGE_FAILED',
          warning: '渠道任务失败或取消，不会自动重新提交。',
        })
      } catch {
        return running(
          taskId,
          stage,
          'save_failed',
          '渠道失败状态尚未保存，请查询同一任务。',
          'IMAGE_SAVE_FAILED',
        )
      }
    }
    if (task.status !== 'succeeded') return unknown(taskId, stage)
    try {
      bytes = await stageArtifact(ctx, taskId, task.bytes)
    } catch (error) {
      const safe = toMediaError(error, 'IMAGE_SAVE_FAILED')
      return running(
        taskId,
        stage,
        safe.code === 'IMAGE_INVALID' ? 'artifact_unavailable' : 'save_failed',
        '渠道已返回成功，但取件校验或本地缓存未完成。请继续查询同一任务。',
        safe.code,
      )
    }
  }
  try {
    const cached = await read<TaskResult>(ctx, taskId, 'result')
    if (cached) return cached
    // 无持久取件锁。所有恢复和并发收取复用同一份字节及稳定素材 ID。
    const output = await service(ctx).complete(
      bytes,
      record.completion,
      await identity(taskId),
    )
    return await commitResult(ctx, {
      ...output,
      taskId,
      stage,
      status: 'succeeded',
      phase: 'saved',
    })
  } catch (error) {
    const safe = toMediaError(error, 'IMAGE_SAVE_FAILED')
    return running(
      taskId,
      stage,
      'save_failed',
      '图片已取回，但本地素材或结果尚未保存完成。请修复存储后查询同一任务。',
      safe.code,
    )
  }
}
