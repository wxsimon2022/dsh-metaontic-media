import type {
  ConfigProvider,
  CredentialProvider,
  VideoClient,
  VideoRequest,
  VideoTaskHandle,
} from '@metaontic/media-contracts'
import {
  METAONTIC_BASE_URL,
  MediaError,
  videoProfile,
  toMediaError,
} from '@metaontic/media-shared'
import { downloadMediaArtifact } from '../image/index.js'

// 参考 dsh-metaontic-video providers/connection.ts 和 providers/seedance.ts。
// 视频走站点根的 doubao 路由，不使用图片 /v1/tasks/doubao。
const taskUrl = new URL(
  '/doubao/api/v3/contents/generations/tasks',
  METAONTIC_BASE_URL,
).href
const successes = new Set([
  'succeeded',
  'success',
  'completed',
  'complete',
  'done',
  'finished',
])
const failures = new Set(['failed', 'failure', 'error'])
const cancellations = new Set(['cancelled', 'canceled'])
const running = new Set([
  'pending',
  'queued',
  'running',
  'processing',
  'submitted',
  'in_progress',
])
const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : {}

function parseId(root: Record<string, unknown>) {
  const nested = obj(root.data)
  const id =
    root.task_id ??
    root.taskId ??
    root.id ??
    nested.task_id ??
    nested.taskId ??
    nested.id
  if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,512}$/.test(id))
    throw new MediaError('VIDEO_UNKNOWN')
  return id
}
function resultUrl(root: Record<string, unknown>) {
  const nested = obj(root.data)
  const value =
    obj(root.content).video_url ??
    root.video_url ??
    obj(nested.content).video_url ??
    nested.video_url ??
    obj(root.output).video_url ??
    obj(nested.output).video_url
  const address = typeof value === 'string' ? value : obj(value).url
  if (typeof address !== 'string' || !URL.canParse(address))
    throw new MediaError('VIDEO_INVALID')
  const url = new URL(address)
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.port ||
    !url.hostname.includes('.') ||
    /^(?:\d+\.){3}\d+$|\.local\.?$|\.localhost\.?$/.test(url.hostname)
  )
    throw new MediaError('VIDEO_INVALID')
  return url
}

export function createVideoClient(
  settings: () => Promise<{
    config: ConfigProvider
    credentials?: CredentialProvider
  }>,
): VideoClient {
  async function session() {
    const { config, credentials } = await settings()
    const key = credentials
      ? await credentials.resolve('video')
      : config.read().apiKey
    if (!key) throw new MediaError('CONFIG_MISSING')
    const account = Buffer.from(
      await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key)),
    ).toString('hex')
    return { key, account }
  }
  async function verify(account: string) {
    const current = await session()
    if (current.account !== account) throw new MediaError('VIDEO_AUTH')
    return current
  }
  async function request(
    account: string,
    url: string,
    body?: object,
    budget = AbortSignal.timeout(40_000),
  ) {
    try {
      const { key } = await verify(account)
      const reply = await fetch(url, {
        method: body ? 'POST' : 'GET',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer ' + key,
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
        signal: budget,
        credentials: 'omit',
        redirect: 'error',
        cache: 'no-store',
      })
      if (body && [400, 401, 403, 404, 422].includes(reply.status))
        throw new MediaError('VIDEO_REJECTED')
      if (!body && reply.status === 429)
        throw new MediaError('VIDEO_RATE_LIMITED')
      if ([401, 403].includes(reply.status)) throw new MediaError('VIDEO_AUTH')
      if (!reply.ok)
        throw new MediaError(
          !body && (reply.status === 408 || reply.status >= 500)
            ? 'VIDEO_QUERY_FAILED'
            : 'VIDEO_UNKNOWN',
        )
      const raw: unknown = await reply.json()
      const root = obj(raw)
      // 拒绝凭证切换后的结果，不继续下载。
      await verify(account)
      return root
    } catch (error) {
      throw toMediaError(error, body ? 'VIDEO_UNKNOWN' : 'VIDEO_QUERY_FAILED')
    }
  }
  return {
    async account() {
      return (await session()).account
    },
    async submit(
      input: VideoRequest,
      account: string,
    ): Promise<VideoTaskHandle> {
      if (
        !videoProfile.models.some((model) => model === input.model) ||
        !videoProfile.ratios.includes(input.aspectRatio) ||
        !videoProfile.resolutions.includes(input.resolution) ||
        !Number.isInteger(input.duration) ||
        input.duration < videoProfile.minDuration ||
        input.duration > videoProfile.maxDuration ||
        !input.prompt.trim() ||
        input.prompt.length > videoProfile.prompt ||
        typeof input.generateAudio !== 'boolean' ||
        (input.firstFrame &&
          (!['image/png', 'image/jpeg', 'image/webp'].includes(
            input.firstFrame.mimeType,
          ) ||
            !input.firstFrame.data.length ||
            input.firstFrame.data.length > videoProfile.referenceBytes))
      )
        throw new MediaError('VIDEO_UNSUPPORTED')
      const content: object[] = [{ type: 'text', text: input.prompt }]
      if (input.firstFrame)
        content.push({
          type: 'image_url',
          image_url: {
            url:
              'data:' +
              input.firstFrame.mimeType +
              ';base64,' +
              Buffer.from(input.firstFrame.data).toString('base64'),
          },
          role: 'first_frame',
        })
      const result = await request(account, taskUrl, {
        model: input.model,
        content,
        duration: input.duration,
        ratio: input.aspectRatio,
        resolution: input.resolution,
        generate_audio: input.generateAudio,
        watermark: false,
      })
      if (result.error || obj(result.data).error)
        throw new MediaError('VIDEO_UNKNOWN')
      return { id: parseId(result), account }
    },
    async query(handle: VideoTaskHandle) {
      if (!/^[A-Za-z0-9_-]{1,512}$/.test(handle.id))
        throw new MediaError('VIDEO_UNKNOWN')
      const budget = AbortSignal.timeout(40_000)
      const result = await request(
        handle.account,
        taskUrl + '/' + encodeURIComponent(handle.id),
        undefined,
        budget,
      )
      const data = obj(result.data)
      const status =
        result.status ??
        result.state ??
        result.task_status ??
        data.status ??
        data.state ??
        data.task_status
      const returnedId =
        result.task_id ??
        result.taskId ??
        result.id ??
        data.task_id ??
        data.taskId ??
        data.id
      if (returnedId !== undefined && returnedId !== handle.id)
        throw new MediaError('VIDEO_UNKNOWN')
      if (typeof status !== 'string') throw new MediaError('VIDEO_UNKNOWN')
      const normalized = status.toLowerCase()
      if (normalized === 'expired') return { status: 'expired' }
      if (failures.has(normalized)) return { status: 'failed' }
      if (cancellations.has(normalized)) return { status: 'cancelled' }
      if (running.has(normalized) && !result.error && !data.error)
        return { status: 'running' }
      if (!successes.has(normalized) || result.error || data.error)
        throw new MediaError('VIDEO_UNKNOWN')
      try {
        // 不传 API 凭证；复用现有公网 HTTPS 去跳转、限流下载器。
        const bytes = await downloadMediaArtifact(
          resultUrl(result).href,
          budget,
          videoProfile.outputBytes,
        )
        await verify(handle.account)
        return { status: 'succeeded', bytes }
      } catch (error) {
        if (
          error instanceof MediaError &&
          ['VIDEO_AUTH', 'CONFIG_MISSING'].includes(error.code)
        )
          throw error
        throw new MediaError('VIDEO_INVALID', error)
      }
    },
  }
}
