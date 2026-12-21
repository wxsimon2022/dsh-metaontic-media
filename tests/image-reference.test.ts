import { test, expect, vi, beforeEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { Readable } from 'node:stream'
import { EventEmitter } from 'node:events'
import { createImageClient } from '@metaontic/media-sdk'
import { ImageService } from '@metaontic/media-core'
import { memoryStorage } from '../apps/dsh/src/adapters/storage-adapter'
const { lookup, get } = vi.hoisted(() => ({ lookup: vi.fn(), get: vi.fn() }))
vi.mock('node:dns/promises', () => ({ lookup }))
vi.mock('node:https', () => ({ get }))
const png = readFileSync('apps/workbuddy/experts/copywriter/assets/expert.png')
const client = createImageClient(async () => {
  throw Error('禁止请求模型')
})
beforeEach(() => {
  vi.resetAllMocks()
  lookup.mockResolvedValue({ address: '8.8.8.8', family: 4 })
})
function response(statusCode: number) {
  get.mockImplementation((_url, options, callback) => {
    expect(options.headers).toBeUndefined()
    expect(options.agent).toBe(false)
    const done = vi.fn()
    options.lookup('example.org', {}, done)
    expect(done).toHaveBeenCalledWith(null, '8.8.8.8', 4)
    callback(Object.assign(Readable.from([png]), { headers: {}, statusCode }))
    return new EventEmitter()
  })
}
test('远程参考图只下载到经校验的公网地址，再按输入顺序传到编辑客户端', async () => {
  response(200)
  const generate = vi.fn(async () => png)
  const service = new ImageService({ ...client, generate }, memoryStorage())
  const result = await service.edit({
    prompt: '保留主体',
    images: [{ url: 'https://example.org/image.png' }],
  })
  expect(generate).toHaveBeenCalledWith(
    expect.objectContaining({
      references: [{ data: png, mimeType: 'image/png' }],
    }),
  )
  expect(result.images[0].version).toBe(2)
  expect(lookup).toHaveBeenCalledTimes(1)
})
test('拒绝内网、地址伪装、非法协议和跳转，不发生成请求', async () => {
  const generate = vi.fn()
  const service = new ImageService({ ...client, generate }, memoryStorage())
  for (const url of [
    'file:///tmp/a',
    'http://host.test',
    'https://127.0.0.1/',
    'https://[::1]/',
    'https://0x7f000001/',
    'https://user:pass@host.test',
    'https://host.test:8080/',
  ])
    await expect(
      service.edit({ prompt: '改图', images: [{ url }] }),
    ).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' })
  expect(lookup).not.toHaveBeenCalled()
  const input = {
    prompt: '改图',
    images: [{ url: 'https://example.org/image.png' }],
  }
  for (const address of [
    '192.168.1.2',
    '169.254.169.254',
    '127.0.0.1',
    '10.1.2.3',
    '168.63.129.16',
  ]) {
    lookup.mockResolvedValueOnce({ address })
    await expect(service.edit(input)).rejects.toMatchObject({
      code: 'IMAGE_REFERENCE_FAILED',
    })
  }
  expect(get).not.toHaveBeenCalled()
  response(302)
  await expect(service.edit(input)).rejects.toMatchObject({
    code: 'IMAGE_REFERENCE_FAILED',
  })
  expect(get).toHaveBeenCalledTimes(1)
  expect(generate).not.toHaveBeenCalled()
})
