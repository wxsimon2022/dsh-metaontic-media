import { downloadArtifact } from './artifact.js'
import type {
  ConfigProvider,
  CredentialProvider,
  ImageClient,
  ImageRequest,
  ImageTaskHandle,
  ImageTaskQuery,
} from '@metaontic/media-contracts'
import {
  imageCapabilities,
  defaultModels,
  imageLimits,
  MediaError,
  METAONTIC_BASE_URL,
  toMediaError,
} from '@metaontic/media-shared'

const success = new Set([
  'succeeded',
  'success',
  'completed',
  'complete',
  'done',
  'finished',
])
const failure = new Set([
  'failed',
  'failure',
  'error',
  'cancelled',
  'canceled',
  'expired',
])
const limit = imageLimits.referenceBytes

export async function downloadMediaArtifact(
  value: unknown,
  signal: AbortSignal,
  maxBytes: number = limit,
) {
  if (typeof value !== 'string' || !URL.canParse(value))
    throw new MediaError('IMAGE_INVALID')
  const url = new URL(value)
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.port ||
    !url.hostname.includes('.') ||
    /^(?:\d+\.){3}\d+$|\.local\.?$|\.localhost\.?$/.test(url.hostname)
  )
    throw new MediaError('IMAGE_INVALID')
  // 取件地址可能属于第三方存储，不转发鉴权头，也不跟随跳转。
  if (url.origin !== new URL(METAONTIC_BASE_URL).origin)
    return downloadArtifact(url, signal, maxBytes)
  const response = await fetch(url.href, {
    method: 'GET',
    credentials: 'omit',
    redirect: 'error',
    signal,
  })
  if (
    !response.ok ||
    !response.body ||
    Number(response.headers.get('content-length')) > maxBytes
  ) {
    await response.body?.cancel()
    throw new MediaError('IMAGE_INVALID')
  }
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      size += value.length
      if (size > maxBytes) throw new MediaError('IMAGE_INVALID')
      chunks.push(value)
    }
  } finally {
    await reader.cancel()
  }
  const bytes = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.length
  }
  return bytes
}

export function createImageClient(
  settings: () => Promise<{
    config: ConfigProvider
    credentials?: CredentialProvider
    model?: string
  }>,
): ImageClient {
  async function session(persistent = true) {
    const { config, credentials, model: legacy } = await settings()
    const resolveKey = async () =>
      credentials ? credentials.resolve('image') : config.read().apiKey
    const key = await resolveKey()
    if (!key) throw new MediaError('CONFIG_MISSING')
    const account = persistent
      ? Buffer.from(
          await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key)),
        ).toString('hex')
      : ''
    return { key, account, legacy, resolveKey }
  }
  async function request(
    context: Awaited<ReturnType<typeof session>>,
    budget: AbortSignal,
    path: string,
    body?: object,
  ) {
    if ((await context.resolveKey()) !== context.key)
      throw new MediaError('IMAGE_UNKNOWN')
    const response = await fetch(METAONTIC_BASE_URL + path, {
      method: body ? 'POST' : 'GET',
      headers: {
        Authorization: 'Bearer ' + context.key,
        'Content-Type': 'application/json',
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.any([budget, AbortSignal.timeout(120_000)]),
      credentials: 'omit',
      redirect: 'error',
      cache: 'no-store',
    })
    if (response.status === 401 || response.status === 403)
      throw new MediaError('IMAGE_AUTH')
    if (
      body &&
      'image' in body &&
      [400, 413, 415, 422].includes(response.status)
    )
      throw new MediaError('IMAGE_EDIT_REJECTED')
    if (!response.ok) throw new MediaError('IMAGE_UNKNOWN')
    const json = await response.json()
    if (!json || typeof json !== 'object') throw new MediaError('IMAGE_UNKNOWN')
    return json
  }
  async function guarded<T>(
    budget: AbortSignal,
    run: () => Promise<T>,
  ): Promise<T> {
    try {
      return await run()
    } catch (error) {
      if (
        budget.aborted ||
        (error instanceof Error &&
          ['TimeoutError', 'AbortError'].includes(error.name))
      )
        throw new MediaError(
          'IMAGE_TIMEOUT',
          error,
          error instanceof MediaError ? error.details : undefined,
        )
      throw error instanceof MediaError
        ? error
        : toMediaError(error, 'IMAGE_UNKNOWN')
    }
  }
  async function submit(
    { prompt, size, count, references, model: resolved }: ImageRequest,
    budget: AbortSignal,
    context: Awaited<ReturnType<typeof session>>,
  ): Promise<ImageTaskHandle> {
    const model = resolved ?? context.legacy ?? defaultModels.image
    if (!Object.hasOwn(imageCapabilities, model))
      throw new MediaError('INVALID_CONFIG')
    const capability = imageCapabilities[model]
    if (
      count !== capability.maxOutputCount ||
      !prompt.trim() ||
      prompt.length > imageLimits.prompt ||
      !capability.operations.includes(references ? 'edit' : 'generate') ||
      !capability.supportedSizes.some((value) => value === size)
    )
      throw new MediaError('IMAGE_UNSUPPORTED')
    if (
      references &&
      (!capability.imageToImage ||
        (!capability.multiImage && references.length > 1) ||
        !references.length ||
        references.length > capability.maxInputImages)
    )
      throw new MediaError('IMAGE_UNSUPPORTED')

    const submitted = await request(context, budget, '/tasks/doubao', {
      model,
      ...(references
        ? {
            image: references.map(
              ({ data, mimeType }) =>
                'data:' +
                mimeType +
                ';base64,' +
                Buffer.from(data).toString('base64'),
            ),
          }
        : {}),
      prompt,
      size,
      n: count,
      response_format: 'url',
      watermark: false,
    })
    const id = submitted.task_id || submitted.id
    if (
      submitted.error ||
      typeof id !== 'string' ||
      !id.trim() ||
      id.length > 512 ||
      /^\.{1,2}$/.test(id)
    )
      throw new MediaError('IMAGE_UNKNOWN')
    return { id, account: context.account }
  }
  async function query(
    handle: ImageTaskHandle,
    budget: AbortSignal,
    context: Awaited<ReturnType<typeof session>>,
  ): Promise<ImageTaskQuery> {
    if (
      context.account !== handle.account ||
      !handle.id ||
      handle.id.length > 512 ||
      /^\.{1,2}$/.test(handle.id)
    )
      throw new MediaError('IMAGE_UNKNOWN')
    const path = '/tasks/' + encodeURIComponent(handle.id)
    budget.throwIfAborted()
    const task = await request(context, budget, path)
    const status = String(task.status ?? '').toLowerCase()
    if (failure.has(status)) return { status: 'failed' }
    if (!status || task.error) throw new MediaError('IMAGE_UNKNOWN')
    if (!success.has(status)) return { status: 'running' }
    try {
      const { artifacts } = await request(context, budget, path + '/artifacts')
      const item =
        Array.isArray(artifacts) &&
        artifacts.find((a) => /image/i.test(a?.type) && a.content_url)
      const bytes = await downloadMediaArtifact(
        item?.content_url,
        AbortSignal.any([budget, AbortSignal.timeout(45_000)]),
      )
      return { status: 'succeeded', bytes }
    } catch (error) {
      const safe = toMediaError(error, 'IMAGE_UNKNOWN')
      throw new MediaError(safe.code, error, { artifactPending: true })
    }
  }
  return {
    async downloadReference(value, remaining) {
      if (!URL.canParse(value) || value.length > 4096 || remaining <= 0)
        throw new MediaError('INVALID_ARGUMENT')
      const url = new URL(value)
      if (
        url.protocol !== 'https:' ||
        url.username ||
        url.password ||
        url.port ||
        url.hash ||
        !url.hostname.includes('.') ||
        /^[\d.]+$|\.(?:internal|local|localhost|lan|home)\.?$/i.test(
          url.hostname,
        )
      )
        throw new MediaError('INVALID_ARGUMENT')
      // 参考图一律通过固定公网地址的下载器，不带模型凭证，不走模型取件的同源快捷路径。
      try {
        return await downloadArtifact(
          url,
          AbortSignal.timeout(45000),
          Math.min(limit, remaining),
        )
      } catch {
        throw new MediaError('IMAGE_REFERENCE_FAILED')
      }
    },

    // Independent MCP calls remain shorter than the 60-second Connector timeout.
    async submit(input) {
      const budget = AbortSignal.timeout(40_000)
      return guarded(budget, async () => submit(input, budget, await session()))
    },
    async verifyTaskAccount(handle) {
      if ((await session()).account !== handle.account)
        throw new MediaError('IMAGE_UNKNOWN')
    },
    async query(handle) {
      const budget = AbortSignal.timeout(40_000)
      return guarded(budget, async () => query(handle, budget, await session()))
    },
    async generate(input) {
      const budget = AbortSignal.timeout(300_000)
      return guarded(budget, async () => {
        const context = await session(false)
        const handle = await submit(input, budget, context)
        for (;;) {
          const task = await query(handle, budget, context)
          if (task.status === 'failed') throw new MediaError('IMAGE_FAILED')
          if (task.status === 'succeeded') return task.bytes
          await new Promise((resolve) => setTimeout(resolve, 3000))
        }
      })
    },
  }
}
