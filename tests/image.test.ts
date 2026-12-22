import { test, expect, vi, afterEach } from 'vitest'
import { createDshApp } from 'dsh-metaontic-media'
import { createWorkBuddyApp } from '@metaontic/media-workbuddy'
import { memoryStorage } from '../apps/dsh/src/adapters/storage-adapter'
import { defaults } from '../apps/dsh/src/settings'
import { ImageService } from '@metaontic/media-core'
import { createImageClient } from '@metaontic/media-sdk'
import { createConfig, mediaModels } from '@metaontic/media-shared'
import type { ImageRatio } from '@metaontic/media-contracts'
import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
const png = readFileSync('apps/workbuddy/experts/copywriter/assets/expert.png')
const key = randomUUID()
const request = { prompt: '蜜瓜', size: '1024x1024', count: 1 as const }
const client = createImageClient(async () => ({
  config: createConfig({ apiKey: key }),
}))
afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})
const ratioCases = {
  '1:1': '1024x1024',
  '16:9': '1424x800',
  '9:16': '800x1424',
  '3:4': '864x1152',
  '4:3': '1152x864',
  '2:3': '832x1248',
  '3:2': '1248x832',
}
test.each(Object.entries(ratioCases))(
  '比例 %s 转换并保留实际文件尺寸',
  async (ratio, size) => {
    const generate = vi.fn(async () => png)
    const storage = memoryStorage()
    const service = new ImageService({ generate }, storage)
    const result = await service.generate({
      prompt: ' 蜜瓜 ',
      aspectRatio: ratio as ImageRatio,
    })
    expect(generate).toHaveBeenLastCalledWith({
      ...request,
      size,
      model: 'doubao-seedream-5-5-261028',
    })
    const [w, h] = ratio.split(':').map(Number)
    const factor = Math.ceil(Math.max(512 / w, 512 / h))
    const image = result.images[0]
    expect(image).toMatchObject({
      assetId: expect.stringMatching(/^[0-9a-f-]{36}$/),
      width: w * factor,
      height: h * factor,
      mimeType: 'image/png',
    })
    const saved = Buffer.from((await storage.read(image.path))!)
    expect([saved.readUInt32BE(16), saved.readUInt32BE(20)]).toEqual([
      image.width,
      image.height,
    ])
    expect(saved.length).toBe(image.bytes)
    expect(result.meetsRequirements).not.toBe(false)
    if (ratio === '1:1') {
      expect(result.original).toBeUndefined()
      expect(saved).toEqual(png)
    } else {
      expect(result.warning).toContain('本地等比补透明边')
      expect(await storage.read(result.original!.path)).toEqual(png)
    }
    expect(generate).toHaveBeenCalledTimes(1)
  },
)
test('校验先于凭证检查，拒绝越权参数及多图，不发请求', async () => {
  const network = vi.fn()
  vi.stubGlobal('fetch', network)
  const app = await createWorkBuddyApp({ env: {} })
  try {
    for (const input of [
      {},
      { prompt: '  ' },
      { count: 0 },
      { count: 2 },
      { aspectRatio: '5:4' },
      { purpose: 'edit' },
      { apiKey: key },
      { model: 'x' },
      { baseURL: 'https://example.com' },
    ]) {
      const args = Object.keys(input).length
        ? { prompt: '蜜瓜', ...input }
        : input
      expect(await app.tools.execute('image_generate', args)).toMatchObject({
        error: { code: 'INVALID_ARGUMENT' },
      })
    }
    expect(
      await app.tools.execute('image_generate', { prompt: '蜜瓜' }),
    ).toMatchObject({ error: { code: 'CONFIG_MISSING' } })
    expect(network).not.toHaveBeenCalled()
  } finally {
    await app.dispose()
  }
})
test('DSH 读取独立图片密钥和模型，轮询期间只提交一次，取件不携带密钥', async () => {
  vi.useFakeTimers()
  const url = 'https://ai.bileego.com/a.png'
  const network = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ task_id: 't1' }))
    .mockResolvedValueOnce(Response.json({ status: 'PROCESSING' }))
    .mockResolvedValueOnce(Response.json({ status: 'succeeded' }))
    .mockResolvedValueOnce(
      Response.json({ artifacts: [{ type: 'image', content_url: url }] }),
    )
    .mockResolvedValueOnce(new Response(png))
  vi.stubGlobal('fetch', network)
  const app = await createDshApp({
    storage: memoryStorage(),
    logger: console,
    credentials: {
      set: vi.fn(),
      describe: vi.fn(),
      resolve: async (ref) =>
        ref === 'METAONTIC_MEDIA_IMAGE_API_KEY' ? { value: key } : undefined,
    },
    preferences: async () => ({
      ...defaults,
      imageUseVideoKey: false,
      imageModel: mediaModels.imageModel[1],
    }),
  })
  try {
    const tool = app.adapter.list().find((t) => t.name === 'image_generate')!
    const result = tool.execute({ prompt: '蜜瓜', purpose: 'cover' })
    await vi.advanceTimersByTimeAsync(3100)
    expect(await result).toMatchObject({
      success: true,
      data: { purpose: 'cover', aspectRatio: '16:9', count: 1 },
    })
    const base = 'https://ai.bileego.com/v1/tasks/'
    expect(network.mock.calls.map((c) => c[0])).toEqual([
      base + 'doubao',
      base + 't1',
      base + 't1',
      base + 't1/artifacts',
      url,
    ])
    expect(network.mock.calls[0][1].headers.Authorization).toBe('Bearer ' + key)
    expect(JSON.parse(network.mock.calls[0][1].body)).toEqual({
      prompt: '蜜瓜',
      size: '1424x800',
      model: mediaModels.imageModel[1],
      n: 1,
      watermark: false,
      response_format: 'url',
    })
    expect(network.mock.calls[4][1].headers).toBeUndefined()
    expect(
      network.mock.calls.filter((c) => c[1].method === 'POST'),
    ).toHaveLength(1)
  } finally {
    await app.dispose()
  }
})
test.each([
  ['IMAGE_AUTH', new Response('', { status: 401 })],
  ['IMAGE_UNKNOWN', Response.json({})],
  ['IMAGE_UNKNOWN', new Error(key)],
  ['IMAGE_TIMEOUT', new DOMException('timeout', 'TimeoutError')],
  [
    'IMAGE_FAILED',
    Response.json({ id: 't' }),
    Response.json({ status: 'failed' }),
  ],
  [
    'IMAGE_INVALID',
    Response.json({ id: 't' }),
    Response.json({ status: 'success' }),
    Response.json({
      artifacts: [{ type: 'image', content_url: 'http://localhost/a' }],
    }),
  ],
] as [string, ...(Response | Error)[]][])(
  '异常 %s 不重提、不泄露凭证',
  async (code, ...responses) => {
    const network = vi.fn()
    for (const response of responses)
      if (response instanceof Error) network.mockRejectedValueOnce(response)
      else network.mockResolvedValueOnce(response)
    vi.stubGlobal('fetch', network)
    const error = await client.generate(request).catch((e) => e)
    expect(error).toMatchObject({ code })
    expect(JSON.stringify(error)).not.toContain(key)
    expect(
      network.mock.calls.filter((c) => c[1].method === 'POST'),
    ).toHaveLength(1)
  },
)
test('无效图片和存储失败不伪造路径', async () => {
  const storage = memoryStorage()
  storage.write = vi.fn().mockRejectedValue(new Error())
  for (const [bytes, code] of [
    [new Uint8Array(5), 'IMAGE_INVALID'],
    [png, 'IMAGE_SAVE_FAILED'],
  ] as const) {
    const service = new ImageService({ generate: async () => bytes }, storage)
    await expect(service.generate({ prompt: '蜜瓜' })).rejects.toMatchObject({
      code,
    })
  }
  expect(storage.write).toHaveBeenCalledOnce()
})

test('有序参考图仅发至固定渠道，拒绝编辑时不改用纯文生图', async () => {
  const network = vi
    .fn()
    .mockResolvedValueOnce(new Response('', { status: 422 }))
  vi.stubGlobal('fetch', network)
  const data = readFileSync(
    'apps/workbuddy/experts/copywriter/assets/expert.png',
  )
  const service = new ImageService(client, {
    ...memoryStorage(),
    importImage: async () => data,
  })
  const imported = await service.inspect({ localPath: 'first.png' })
  const other = await service.edit({
    mode: 'resize',
    images: [{ assetId: imported.image.id }],
    prompt: '缩小',
    size: '80x80',
  })
  await expect(
    service.edit({
      prompt: '按顺序',
      images: [{ assetId: other.images[0].id }, { assetId: imported.image.id }],
    }),
  ).rejects.toMatchObject({ code: 'IMAGE_EDIT_REJECTED' })
  expect(network).toHaveBeenCalledTimes(1)
  const [url, options] = network.mock.calls[0]
  expect(url).toBe('https://ai.bileego.com/v1/tasks/doubao')
  expect(options.redirect).toBe('error')
  const body = JSON.parse(options.body)
  expect(body.image).toHaveLength(2)
  expect(body.image[1]).toBe('data:image/png;base64,' + data.toString('base64'))
  expect(
    Buffer.from(body.image[0].split(',')[1], 'base64').readUInt32BE(16),
  ).toBe(80)
})
