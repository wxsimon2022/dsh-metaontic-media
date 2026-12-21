import { test, expect, vi } from 'vitest'
import type { ClientOptions } from './index.js'
import { testConnection } from './connection.js'
test('配置允许延迟读取凭据', async () => {
  const getToken = vi.fn(async () => '')
  const options: ClientOptions = {
    getToken,
  }
  expect(getToken).not.toHaveBeenCalled()
  await options.getToken()
  expect(getToken).toHaveBeenCalledOnce()
})
test.each([
  [200, { data: [{ id: 'model-a' }] }, 'SUCCESS'],
  [200, {}, 'INVALID_RESPONSE'],
  [401, {}, 'INVALID_API_KEY'],
  [403, {}, 'PERMISSION_DENIED'],
  [429, {}, 'RATE_LIMITED'],
  [500, {}, 'SERVICE_UNAVAILABLE'],
  [503, {}, 'SERVICE_UNAVAILABLE'],
  [302, {}, 'INVALID_RESPONSE'],
])('连接测试 HTTP %i 返回 %s', async (status, body, code) => {
  const fetchMock = vi.fn(
    async () => new Response(JSON.stringify(body), { status }),
  )
  vi.stubGlobal('fetch', fetchMock)
  const result = await testConnection('test-key')
  expect(result.code).toBe(code)
  if (status === 200 && code === 'SUCCESS')
    expect(result.models).toEqual(['model-a'])
  expect(fetchMock).toHaveBeenCalledOnce()
  vi.unstubAllGlobals()
})
test('空白密钥不发送请求', async () => {
  const fetchMock = vi.fn()
  vi.stubGlobal('fetch', fetchMock)
  expect((await testConnection('   ')).code).toBe('CONFIG_MISSING')
  expect(fetchMock).not.toHaveBeenCalled()
  vi.unstubAllGlobals()
})
test.each([
  new Error('offline'),
  Object.assign(new Error('late'), { name: 'TimeoutError' }),
])('连接异常不泄露凭证', async (error) => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(error))
  const result = await testConnection('private-key')
  expect(['NETWORK_ERROR', 'TIMEOUT']).toContain(result.code)
  expect(JSON.stringify(result)).not.toContain('private-key')
  vi.unstubAllGlobals()
})
