import { downloadArtifact } from './artifact.js'
import type { ConfigProvider, ImageClient } from '@metaontic/media-contracts'
import {
  imageCapabilities,
  mediaModels,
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
const limit = 24 * 1024 * 1024

async function download(value: unknown, signal: AbortSignal) {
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
    return downloadArtifact(url, signal, limit)
  const response = await fetch(url.href, {
    method: 'GET',
    credentials: 'omit',
    redirect: 'error',
    signal,
  })
  if (
    !response.ok ||
    !response.body ||
    Number(response.headers.get('content-length')) > limit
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
      if (size > limit) throw new MediaError('IMAGE_INVALID')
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
  settings: () => Promise<{ config: ConfigProvider; model?: string }>,
): ImageClient {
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
    async generate({ prompt, size, count, references }) {
      const { config, model = mediaModels.imageModel[0] } = await settings()
      const key = config.read().apiKey
      if (!key) throw new MediaError('CONFIG_MISSING')
      if (!mediaModels.imageModel.some((id) => id === model))
        throw new MediaError('INVALID_CONFIG')
      const capability = imageCapabilities[model]
      if (
        count !== 1 ||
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
      const budget = AbortSignal.timeout(300_000)
      async function request(path: string, body?: object) {
        const response = await fetch(METAONTIC_BASE_URL + path, {
          method: body ? 'POST' : 'GET',
          headers: {
            Authorization: 'Bearer ' + key,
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
          references &&
          [400, 413, 415, 422].includes(response.status)
        )
          throw new MediaError('IMAGE_EDIT_REJECTED')
        if (!response.ok) throw new MediaError('IMAGE_UNKNOWN')
        const json = await response.json()
        if (!json || typeof json !== 'object')
          throw new MediaError('IMAGE_UNKNOWN')
        return json
      }
      try {
        // 付费提交只有这一个入口。状态不明时不切换模型、通道或同步接口重发。
        const submitted = await request('/tasks/doubao', {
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
          /^\.{1,2}$/.test(id)
        )
          throw new MediaError('IMAGE_UNKNOWN')
        const path = '/tasks/' + encodeURIComponent(id)
        for (;;) {
          budget.throwIfAborted()
          const task = await request(path)
          const status = String(task.status ?? '').toLowerCase()
          if (failure.has(status)) throw new MediaError('IMAGE_FAILED')
          if (!status || task.error) throw new MediaError('IMAGE_UNKNOWN')
          if (success.has(status)) break
          await new Promise((resolve) => setTimeout(resolve, 3000))
        }
        const { artifacts } = await request(path + '/artifacts')
        const item =
          Array.isArray(artifacts) &&
          artifacts.find((a) => /image/i.test(a?.type) && a.content_url)
        return await download(
          item?.content_url,
          AbortSignal.any([budget, AbortSignal.timeout(45_000)]),
        )
      } catch (error) {
        if (
          budget.aborted ||
          (error instanceof Error &&
            ['TimeoutError', 'AbortError'].includes(error.name))
        )
          throw new MediaError('IMAGE_TIMEOUT')
        throw toMediaError(error, 'IMAGE_UNKNOWN')
      }
    },
  }
}
