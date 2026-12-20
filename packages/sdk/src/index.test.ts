import { test, expect, vi } from 'vitest'
import type { ClientOptions } from './index.js'
test('配置允许延迟读取凭据', async () => {
  const getToken = vi.fn(async () => '')
  const options: ClientOptions = {
    getToken,
  }
  expect(getToken).not.toHaveBeenCalled()
  await options.getToken()
  expect(getToken).toHaveBeenCalledOnce()
})
