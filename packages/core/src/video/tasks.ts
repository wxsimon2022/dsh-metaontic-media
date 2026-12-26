import type {
  SavedVideo,
  ToolContext,
  VideoGenerateInput,
  VideoParameters,
  VideoTaskHandle,
  VideoRequest,
  StorageProvider,
} from '@metaontic/media-contracts'
import { MediaError, videoProfile, toMediaError } from '@metaontic/media-shared'
import { ImageService } from '../image/index.js'
import { imageMetadata } from '../image/metadata.js'
import { validatePixels } from '../image/resize.js'
import { validateVideo } from './mp4.js'

type Start = {
  account: string
  fingerprint: string
  requested: VideoParameters
  createdAt: string
}
type State = {
  taskId: string
  status: 'running' | 'unknown' | 'failed' | 'cancelled'
  phase:
    | 'submitting'
    | 'queued'
    | 'submission_unknown'
    | 'query_failed'
    | 'artifact_unavailable'
    | 'save_failed'
    | 'provider_failed'
    | 'provider_rejected'
    | 'provider_expired'
  retryable: boolean
  retryAfterMs?: number
  warning?: string
}
type Completed = {
  taskId: string
  status: 'succeeded'
  phase: 'saved'
  video: SavedVideo
}
type Result = State | Completed
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const path = (id: string, file: string) => {
  if (!uuid.test(id)) throw new MediaError('INVALID_ARGUMENT')
  return 'video-tasks/' + id.toLowerCase() + '/' + file
}
const encoder = new TextEncoder()
async function hash(data: Uint8Array) {
  return new Uint8Array(
    await crypto.subtle.digest('SHA-256', new Uint8Array(data)),
  )
}
async function read(ctx: ToolContext, id: string, file: string, limit: number) {
  const p = path(id, file)
  try {
    const bytes = ctx.storage.readPreview
      ? await ctx.storage.readPreview(p, limit)
      : await ctx.storage.read(p)
    if (
      (!bytes && (await ctx.storage.exists(p))) ||
      (bytes && bytes.length > limit)
    )
      throw new MediaError('VIDEO_INVALID')
    return bytes
  } catch (error) {
    if ((error as { code?: string }).code === 'ENOENT') return undefined
    throw error
  }
}
async function json<T>(
  ctx: ToolContext,
  id: string,
  file: string,
): Promise<T | undefined> {
  const bytes = await read(ctx, id, file + '.json', 64 * 1024)
  return bytes ? (JSON.parse(new TextDecoder().decode(bytes)) as T) : undefined
}
async function create(
  ctx: ToolContext,
  id: string,
  file: string,
  value: unknown,
) {
  if (!ctx.storage.writeOnce) throw new MediaError('VIDEO_UNSUPPORTED')
  return ctx.storage.writeOnce(
    path(id, file + '.json'),
    encoder.encode(JSON.stringify(value)),
  )
}
const state = (
  taskId: string,
  status: State['status'],
  phase: State['phase'],
  retryable = false,
  warning?: string,
): State => ({
  taskId,
  status,
  phase,
  retryable,
  ...(retryable
    ? {
        retryAfterMs:
          phase === 'query_failed' ||
          phase === 'artifact_unavailable' ||
          phase === 'save_failed'
            ? 15000
            : 5000,
      }
    : {}),
  ...(warning ? { warning } : {}),
})
async function account(ctx: ToolContext) {
  if (!ctx.videoClient) throw new MediaError('VIDEO_UNSUPPORTED')
  return ctx.videoClient.account()
}
async function authorizedStart(ctx: ToolContext, id: string) {
  const start = await json<Start>(ctx, id, 'started')
  if (!start) throw new MediaError('INVALID_ARGUMENT')
  if (start.account !== (await account(ctx))) throw new MediaError('VIDEO_AUTH')
  return start
}
async function submitState(
  ctx: ToolContext,
  id: string,
  start: Start,
): Promise<Result> {
  const done = await json<Result>(ctx, id, 'result')
  if (done) return done
  if (await json<VideoTaskHandle>(ctx, id, 'handle'))
    return state(id, 'running', 'queued', true)
  if (
    (await json<State>(ctx, id, 'submission-error')) ||
    Date.now() - Date.parse(start.createdAt) > 60_000
  )
    return state(
      id,
      'unknown',
      'submission_unknown',
      false,
      '渠道可能已受理，尚无可查询句柄；核对原请求，禁止换编号再次提交。',
    )
  return state(id, 'running', 'submitting', true)
}
async function firstFrame(
  input: VideoGenerateInput,
  ctx: ToolContext,
): Promise<VideoRequest['firstFrame']> {
  if (!input.firstFrame) return
  const ref = input.firstFrame
  let bytes: Uint8Array
  if ('assetId' in ref) {
    bytes = (
      await new ImageService(undefined, ctx.storage, ctx.assets).readVersion(
        ref.assetId,
        ref.versionId,
      )
    ).data
  } else if ('localPath' in ref) {
    if (!ctx.storage.importImage) throw new MediaError('VIDEO_UNSUPPORTED')
    bytes = await ctx.storage.importImage(ref.localPath)
  } else {
    if (!ctx.imageClient?.downloadReference)
      throw new MediaError('VIDEO_UNSUPPORTED')
    bytes = await ctx.imageClient.downloadReference(
      ref.url,
      videoProfile.referenceBytes,
    )
  }
  if (!bytes.length || bytes.length > videoProfile.referenceBytes)
    throw new MediaError('VIDEO_UNSUPPORTED')
  const meta = imageMetadata(bytes)
  await validatePixels(bytes)
  return { data: bytes, mimeType: meta.mimeType }
}
export async function submitVideoTask(
  input: VideoGenerateInput,
  ctx: ToolContext,
): Promise<Result> {
  const id = input.requestId.toLowerCase()
  const { model, duration, aspectRatio, resolution, generateAudio } = input
  const requested = { model, duration, aspectRatio, resolution, generateAudio }
  if (input.confirmed !== true || !ctx.storage.writeOnce || !ctx.videoClient)
    throw new MediaError('VIDEO_UNSUPPORTED')
  const current = await account(ctx)
  // 只落盘授权请求摘要，不记录提示词、参考地址、密钥或原始输入。
  const fingerprint = Buffer.from(
    await hash(
      encoder.encode(
        JSON.stringify(input, (_, v) =>
          v && typeof v === 'object' && !Array.isArray(v)
            ? Object.fromEntries(
                Object.entries(v).sort(([a], [b]) => a.localeCompare(b)),
              )
            : v,
        ),
      ),
    ),
  ).toString('hex')
  const existing = await json<Start>(ctx, id, 'started')
  if (existing) {
    if (existing.account !== current) throw new MediaError('VIDEO_AUTH')
    if (existing.fingerprint !== fingerprint)
      throw new MediaError('INVALID_ARGUMENT')
    return submitState(ctx, id, existing)
  }
  const frame = await firstFrame(input, ctx)
  const start: Start = {
    account: current,
    fingerprint,
    requested,
    createdAt: new Date().toISOString(),
  }
  if (!(await create(ctx, id, 'started', start))) {
    const previous = await authorizedStart(ctx, id)
    if (previous.fingerprint !== fingerprint)
      throw new MediaError('INVALID_ARGUMENT')
    return submitState(ctx, id, previous)
  }
  try {
    const handle = await ctx.videoClient.submit(
      { ...requested, prompt: input.prompt, firstFrame: frame },
      current,
    )
    if (handle.account !== current) throw new MediaError('VIDEO_AUTH')
    await create(ctx, id, 'handle', handle)
    return state(id, 'running', 'queued', true)
  } catch (error) {
    if (toMediaError(error, 'VIDEO_UNKNOWN').code === 'VIDEO_REJECTED')
      return commit(
        ctx,
        state(
          id,
          'failed',
          'provider_rejected',
          false,
          '渠道明确拒绝请求，请核对参数或账户权限。',
        ),
      )
    const uncertain = state(
      id,
      'unknown',
      'submission_unknown',
      false,
      '提交结果不明，禁止自动重试或更换请求编号。',
    )
    await create(ctx, id, 'submission-error', uncertain)
    return uncertain
  }
}
async function artifact(ctx: ToolContext, id: string) {
  const raw = await read(ctx, id, 'artifact.bin', videoProfile.outputBytes + 32)
  if (!raw) return
  const bytes = raw.subarray(32)
  if (
    raw.length <= 32 ||
    !(await hash(bytes)).every((byte, i) => byte === raw[i])
  )
    throw new MediaError('VIDEO_INVALID')
  validateVideo(bytes)
  return bytes
}
async function saveArtifact(ctx: ToolContext, id: string, bytes: Uint8Array) {
  validateVideo(bytes)
  const raw = new Uint8Array(bytes.length + 32)
  raw.set(await hash(bytes))
  raw.set(bytes, 32)
  if (!ctx.storage.writeOnce) throw new MediaError('VIDEO_UNSUPPORTED')
  await ctx.storage.writeOnce(path(id, 'artifact.bin'), raw)
  const verified = await artifact(ctx, id)
  if (!verified) throw new MediaError('VIDEO_SAVE_FAILED')
  return verified
}
async function commit(ctx: ToolContext, result: Result) {
  if (await create(ctx, result.taskId, 'result', result)) return result
  const old = await json<Result>(ctx, result.taskId, 'result')
  if (!old) throw new MediaError('VIDEO_SAVE_FAILED')
  return old
}
const queries = new WeakMap<StorageProvider, Map<string, Promise<Result>>>()
export async function getVideoTask(
  taskId: string,
  ctx: ToolContext,
): Promise<Result> {
  const id = taskId.toLowerCase()
  const start = await authorizedStart(ctx, id)
  let active = queries.get(ctx.storage)
  if (!active) {
    active = new Map()
    queries.set(ctx.storage, active)
  }
  const key = id + ':' + start.account
  let pending = active.get(key)
  if (!pending) {
    pending = getVideoTaskOnce(id, ctx, start).finally(() => active.delete(key))
    active.set(key, pending)
  }
  const result = await pending
  if ((await account(ctx)) !== start.account) throw new MediaError('VIDEO_AUTH')
  return result
}
async function getVideoTaskOnce(
  id: string,
  ctx: ToolContext,
  start: Start,
): Promise<Result> {
  const previous = await json<Result>(ctx, id, 'result')
  if (previous && previous.status !== 'succeeded') return previous
  const handle = await json<VideoTaskHandle>(ctx, id, 'handle')
  if (!handle) return submitState(ctx, id, start)
  if (handle.account !== start.account) throw new MediaError('VIDEO_AUTH')
  try {
    let bytes = await artifact(ctx, id)
    if (previous && !bytes)
      return state(
        id,
        'running',
        'save_failed',
        false,
        '已保存的视频文件缺失，请核对存储。',
      )
    if (!bytes) {
      const reply = await ctx.videoClient!.query(handle)
      if ((await account(ctx)) !== start.account)
        throw new MediaError('VIDEO_AUTH')
      if (reply.status === 'running')
        return state(id, 'running', 'queued', true)
      if (reply.status === 'expired')
        return commit(ctx, state(id, 'failed', 'provider_expired'))
      if (reply.status === 'failed' || reply.status === 'cancelled')
        return commit(ctx, state(id, reply.status, 'provider_failed'))
      if (reply.status !== 'succeeded') throw new MediaError('VIDEO_UNKNOWN')
      bytes = await saveArtifact(ctx, id, reply.bytes)
    }
    if ((await account(ctx)) !== start.account)
      throw new MediaError('VIDEO_AUTH')
    if (previous) return previous
    return await commit(ctx, {
      taskId: id,
      status: 'succeeded',
      phase: 'saved',
      video: {
        assetId: id,
        versionId: id,
        mediaType: 'video',
        filename: 'video.mp4',
        mimeType: 'video/mp4',
        size: bytes.length,
        createdAt: start.createdAt,
        requested: start.requested,
      },
    })
  } catch (error) {
    const code = toMediaError(error, 'VIDEO_SAVE_FAILED').code
    if (code === 'VIDEO_AUTH' || code === 'CONFIG_MISSING')
      return state(
        id,
        'running',
        'query_failed',
        false,
        '请恢复原视频账户后查询。',
      )
    if (code === 'VIDEO_UNKNOWN')
      return state(
        id,
        'unknown',
        'query_failed',
        false,
        '渠道任务状态无法核实，请核对原任务，不要重提。',
      )
    return state(
      id,
      'running',
      code === 'VIDEO_INVALID'
        ? 'artifact_unavailable'
        : code === 'VIDEO_QUERY_FAILED' || code === 'VIDEO_RATE_LIMITED'
          ? 'query_failed'
          : 'save_failed',
      true,
      code === 'VIDEO_RATE_LIMITED'
        ? '渠道查询受限，稍后恢复同一任务，不要重提。'
        : '查询、取件或保存尚未完成，继续查询同一任务，不要重提。',
    )
  }
}
export async function readSavedVideo(taskId: string, ctx: ToolContext) {
  const id = taskId.toLowerCase()
  const start = await authorizedStart(ctx, id)
  const result = await json<Result>(ctx, id, 'result')
  if (result?.status !== 'succeeded') throw new MediaError('VIDEO_INVALID')
  const bytes = await artifact(ctx, id)
  if (!bytes || bytes.length !== result.video.size)
    throw new MediaError('VIDEO_INVALID')
  if ((await account(ctx)) !== start.account) throw new MediaError('VIDEO_AUTH')
  return { id, bytes, result }
}
export async function deliverVideoTask(taskId: string, ctx: ToolContext) {
  const { id, bytes, result } = await readSavedVideo(taskId, ctx)
  const delivery = ctx.storage.stageVideoDelivery
    ? await ctx.storage
        .stageVideoDelivery(id, bytes)
        .catch(() => ({ mode: 'unavailable' as const }))
    : { mode: 'unavailable' as const }
  return { taskId: id, video: result.video, delivery }
}

// 本地历史只读取小型日志及请求规格，绝不查询渠道、下载 MP4 或暴露账户摘要。
export async function localVideoTask(
  taskId: string,
  ctx: ToolContext,
  expectedAccount?: string,
) {
  const id = taskId.toLowerCase()
  if (!uuid.test(id) || !ctx.videoClient) return
  const start = await json<Start>(ctx, id, 'started')
  if (!start) return
  const current = await account(ctx).catch(() => undefined)
  if (
    !current ||
    start.account !== current ||
    (expectedAccount && expectedAccount !== current)
  )
    return
  const { model, duration, aspectRatio, resolution, generateAudio } =
    start.requested
  if (
    !videoProfile.models.some((m) => m === model) ||
    !videoProfile.ratios.includes(aspectRatio) ||
    !videoProfile.resolutions.includes(resolution) ||
    !Number.isInteger(duration) ||
    duration < videoProfile.minDuration ||
    duration > videoProfile.maxDuration ||
    typeof generateAudio !== 'boolean' ||
    !Number.isFinite(Date.parse(start.createdAt))
  )
    throw new MediaError('VIDEO_INVALID')
  let result = await submitState(ctx, id, start)
  if (
    result.status === 'succeeded' &&
    !(await ctx.storage.exists(path(id, 'artifact.bin')))
  )
    result = state(id, 'running', 'save_failed', false)
  if ((await account(ctx).catch(() => undefined)) !== current) return
  return {
    taskId: id,
    createdAt: start.createdAt,
    requested: { model, duration, aspectRatio, resolution, generateAudio },
    status: result.status,
    phase: result.phase,
    ...(result.status === 'succeeded' ? {} : { retryable: result.retryable }),
  }
}
