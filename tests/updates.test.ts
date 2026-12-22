import { expect, test, vi, afterEach } from 'vitest'
import { latestVersion } from '../apps/mcp/src/registry'
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})
test('Registry 不可用或超时不影响本地诊断', async () => {
  const api = vi
    .fn()
    .mockRejectedValueOnce(Error('offline'))
    .mockRejectedValueOnce(new DOMException('timeout', 'TimeoutError'))
  vi.stubGlobal('fetch', api)
  const timeout = vi.spyOn(AbortSignal, 'timeout')
  await expect(latestVersion()).rejects.toThrow('offline')
  await expect(latestVersion()).rejects.toThrow('timeout')
  expect(timeout).toHaveBeenCalledWith(3000)
  expect(api).toHaveBeenCalledTimes(2)
})
test('仅缓存可信正式版本', async () => {
  const api = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ name: 'other', version: '1.0.10' }))
    .mockResolvedValueOnce(
      Response.json({ name: 'metaontic-media-mcp', version: '1.0.10' }),
    )
  vi.stubGlobal('fetch', api)
  await expect(latestVersion()).rejects.toThrow()
  expect(await latestVersion()).toBe('1.0.10')
  expect(await latestVersion()).toBe('1.0.10')
  expect(api).toHaveBeenCalledTimes(2)
  expect(api.mock.calls[0][0]).toBe(
    'https://registry.npmjs.org/metaontic-media-mcp/latest',
  )
})
