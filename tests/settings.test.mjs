import { test, expect, vi, afterEach } from 'vitest'
import { randomUUID } from 'node:crypto'
import { testConnection } from '@metaontic/media-sdk'
import { METAONTIC_BASE_URL } from '@metaontic/media-shared'
import { createWorkBuddyApp } from '@metaontic/media-workbuddy'
import { createDshApp } from 'dsh-metaontic-media'
import { settingsAction } from '../apps/dsh/src/adapters/credentials'
afterEach(() => vi.unstubAllGlobals())

test.each([
  [401, 'API Key 无效，请检查后重试'],
  [403, '当前账户权限不足'],
  [408, '请求超时'],
  [503, '服务暂时不可用'],
  [302, '服务暂时不可用'],
  [429, '服务暂时不可用'],
])('安全映射 HTTP %i', async (status, message) => {
  const key = randomUUID()
  const request = vi.fn(
    async () =>
      new Response(key, {
        status,
        headers: { location: 'https://example.invalid' },
      }),
  )
  vi.stubGlobal('fetch', request)
  expect(await testConnection(key)).toBe(message)
  expect(request).toHaveBeenCalledOnce()
  expect(request).toHaveBeenCalledWith(
    METAONTIC_BASE_URL + '/models',
    expect.objectContaining({
      method: 'GET',
      redirect: 'manual',
      headers: { Authorization: 'Bearer ' + key },
    }),
  )
})
test('网络异常、超时、伪成功及空凭证', async () => {
  const request = vi
    .fn()
    .mockRejectedValueOnce(new Error())
    .mockRejectedValueOnce(new DOMException('', 'TimeoutError'))
    .mockResolvedValueOnce(Response.json({ error: 'invalid' }))
  vi.stubGlobal('fetch', request)
  expect(await testConnection('')).toContain('无效')
  expect(request).not.toHaveBeenCalled()
  for (const message of ['网络连接失败', '请求超时', '服务暂时不可用'])
    expect(await testConnection(randomUUID())).toBe(message)
})
test('宿主保存更新、留空保留、重新创建应用读取，双端忽略用户地址', async () => {
  let value
  const credentials = {
    describe: async () => ({ configured: !!value }),
    set: vi.fn(async (_, key) => {
      value = key
    }),
    resolve: async () => (value ? { value } : undefined),
  }
  const host = {
    credentials,
    storage: {},
    logger: {},
    readConfig: () => ({ baseUrl: 'https://example.invalid' }),
  }
  const first = await createDshApp(host)
  expect(first.runtime.getStatus()).toBe('unconfigured')
  await first.dispose()
  const request = vi.fn(async () => Response.json({ data: [] }))
  vi.stubGlobal('fetch', request)
  expect((await settingsAction(credentials, 'save', '')).saved).toBeUndefined()
  for (const key of [randomUUID(), randomUUID()]) {
    const result = await settingsAction(credentials, 'save', key)
    expect(result.saved).toBe(true)
    expect(JSON.stringify(result)).not.toContain(key)
    await settingsAction(credentials, 'save', '')
    expect(value).toBe(key)
  }
  expect(credentials.set).toHaveBeenCalledTimes(2)
  expect((await settingsAction(credentials, 'test')).message).toBe(
    '连接成功，API Key 验证通过。',
  )
  const apps = [
    await createDshApp(host),
    await createWorkBuddyApp({
      env: {
        METAONTIC_API_KEY: value,
        METAONTIC_BASE_URL: 'https://example.invalid',
      },
    }),
  ]
  for (const app of apps) {
    expect(app.runtime.getStatus()).toBe('ready')
    expect(await app.testConnection()).toBe('连接成功，API Key 验证通过。')
    await app.dispose()
  }
  for (const [url, options] of request.mock.calls) {
    expect(url).toBe(METAONTIC_BASE_URL + '/models')
    expect(options.headers.Authorization).toBe('Bearer ' + value)
  }
})
