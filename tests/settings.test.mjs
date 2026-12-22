import { test, expect, vi, afterEach } from 'vitest'
import { randomUUID } from 'node:crypto'
import { testConnection } from '@metaontic/media-sdk'
import { METAONTIC_BASE_URL } from '@metaontic/media-shared'
import { createWorkBuddyApp } from '@metaontic/media-workbuddy'
import { createDshApp } from 'dsh-metaontic-media'
import { settingsAction } from '../apps/dsh/src/adapters/credentials'
afterEach(() => vi.unstubAllGlobals())

test.each([
  [401, 'INVALID_API_KEY'],
  [403, 'PERMISSION_DENIED'],
  [408, 'TIMEOUT'],
  [503, 'SERVICE_UNAVAILABLE'],
  [302, 'INVALID_RESPONSE'],
  [429, 'RATE_LIMITED'],
])('安全映射 HTTP %i', async (status, code) => {
  const key = randomUUID()
  const request = vi.fn(
    async () =>
      new Response(key, {
        status,
        headers: { location: 'https://example.invalid' },
      }),
  )
  vi.stubGlobal('fetch', request)
  expect((await testConnection(key)).code).toBe(code)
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
  expect((await testConnection('')).code).toBe('CONFIG_MISSING')
  expect(request).not.toHaveBeenCalled()
  for (const code of ['NETWORK_ERROR', 'TIMEOUT', 'INVALID_RESPONSE'])
    expect((await testConnection(randomUUID())).code).toBe(code)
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
    expect(request).toHaveBeenCalledOnce()
    const [url, options] = request.mock.calls[0]
    expect(url).toBe(METAONTIC_BASE_URL + '/models')
    expect(options.headers.Authorization).toBe('Bearer ' + key)
    request.mockClear()
  }
  expect(credentials.set).toHaveBeenCalledTimes(2)
  expect((await settingsAction(credentials, 'test')).message).toBe(
    'MetaOntic AI 连接成功',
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
    expect((await app.testConnection()).code).toBe('SUCCESS')
    await app.dispose()
  }
  for (const [url, options] of request.mock.calls) {
    expect(url).toBe(METAONTIC_BASE_URL + '/models')
    expect(options.headers.Authorization).toBe('Bearer ' + value)
  }
})

import { defaults, invalidSettings } from '../apps/dsh/src/settings'
test('DSH 三类密钥独立保存、验证与重置，偏好存储不包含密钥', async () => {
  const values = new Map()
  const store = {
    describe: async (key) => ({
      configured: values.has(key),
      source: values.has(key) ? 'file' : undefined,
    }),
    resolve: async (key) => ({ value: values.get(key) }),
    set: async (k, v) => values.set(k, v),
    unset: async (k) => values.delete(k),
  }
  let global
  const db = {
    loadAll: async () => ({ global }),
    setGlobal: async (p) => {
      global = p
    },
  }
  const value = { ...defaults, imageUseVideoKey: false, pollIntervalMs: 1200 }
  const keys = {
    apiKey: randomUUID(),
    imageApiKey: randomUUID(),
    textApiKey: randomUUID(),
  }
  const request = vi.fn(async () => Response.json({ data: [] }))
  vi.stubGlobal('fetch', request)
  const result = await settingsAction(store, 'save', undefined, db, {
    value,
    keys,
  })
  expect(request).toHaveBeenCalledTimes(3)
  const before = new Map(values)
  request.mockResolvedValueOnce(Response.json({ data: [] }))
  request.mockResolvedValueOnce(new Response(null, { status: 401 }))
  const rejected = await settingsAction(store, 'save', undefined, db, {
    value: { ...value, pollIntervalMs: 2200 },
    keys: { apiKey: randomUUID(), imageApiKey: randomUUID() },
  })
  expect(rejected.saved).toBeUndefined()
  expect(rejected.message).toContain('图片密钥验证失败')
  expect(values).toEqual(before)
  expect(global).toEqual(value)
  expect(result.secrets).toEqual({
    apiKey: true,
    imageApiKey: true,
    textApiKey: true,
  })
  expect(global).toEqual(value)
  const fetch = vi.fn(async () =>
    Response.json({ data: [{ id: value.textModel }, { id: keys.textApiKey }] }),
  )
  vi.stubGlobal('fetch', fetch)
  const checks = await settingsAction(store, 'test', undefined, db)
  expect(checks.models).toEqual([value.textModel])
  expect(fetch).toHaveBeenCalledTimes(3)
  for (const key of Object.values(keys))
    expect(JSON.stringify([global, result, checks])).not.toContain(key)
  await settingsAction(store, 'save', undefined, db, {
    value: defaults,
    keys: {},
  })
  fetch.mockClear()
  await settingsAction(store, 'test', undefined, db)
  expect(fetch).toHaveBeenCalledOnce()
  expect((await settingsAction(store, 'reset', undefined, db)).configured).toBe(
    false,
  )
  expect(values.size).toBe(0)
  expect(global).toEqual(defaults)
})
test('拒绝越界偏好与无效裁剪时间', () => {
  expect(invalidSettings({ ...defaults, seamTrimSeconds: '0.5,0' })).toBe('')
  for (const p of [
    { pollIntervalMs: 999 },
    { maxWaitMs: 1000 },
    { seamTrimSeconds: '3.1' },
    { apiKey: randomUUID() },
    { model: 'fake' },
  ])
    expect(invalidSettings({ ...defaults, ...p })).toBeTruthy()
})

import { migratePreferences } from '../apps/dsh/src/settings'
test('历史设置补齐、非法字段单项恢复，未来格式禁止覆盖', async () => {
  const old = { imageUseVideoKey: false, pollIntervalMs: 2200, obsolete: 'x' }
  expect(migratePreferences(old).value).toEqual({
    ...defaults,
    imageUseVideoKey: false,
    pollIntervalMs: 2200,
  })
  expect(migratePreferences({ ...old, imageModel: 'invalid' })).toMatchObject({
    message: expect.stringContaining('imageModel'),
    value: { imageUseVideoKey: false, imageModel: defaults.imageModel },
  })
  const setGlobal = vi.fn()
  const result = await settingsAction(
    { describe: async () => ({ configured: false }) },
    'save',
    undefined,
    { loadAll: async () => ({ global: { schemaVersion: 99 } }), setGlobal },
    { value: defaults, keys: {} },
  )
  expect(result.message).toContain('不兼容')
  expect(setGlobal).not.toHaveBeenCalled()
})
test('同一实例首次配置、换钥、删除和选择独立账户，连接与提交一致', async () => {
  const values = new Map()
  const preferences = { ...defaults }
  const app = await createDshApp({
    credentials: { resolve: async (ref) => ({ value: values.get(ref) }) },
    preferences: async () => preferences,
    storage: {},
    logger: console,
  })
  const network = vi.fn(async (url) =>
    url.endsWith('/models')
      ? Response.json({ data: [] })
      : new Response('', { status: 403 }),
  )
  vi.stubGlobal('fetch', network)
  const health = async () =>
    (await app.tools.execute('media_health_check')).data.configured
  try {
    expect(await health()).toBe(false)
    for (const shared of [true, true, false]) {
      preferences.imageUseVideoKey = shared
      const key = randomUUID()
      values.set(
        shared ? 'METAONTIC_API_KEY' : 'METAONTIC_MEDIA_IMAGE_API_KEY',
        key,
      )
      expect(await health()).toBe(true)
      expect(
        (await app.tools.execute('media_connection_test')).data.success,
      ).toBe(true)
      expect(
        await app.tools.execute('image_generate', { prompt: '独立验证' }),
      ).toMatchObject({ error: { code: 'IMAGE_AUTH' } })
      expect(
        network.mock.calls.slice(-2).map((c) => c[1].headers.Authorization),
      ).toEqual(['Bearer ' + key, 'Bearer ' + key])
      expect(
        (await app.tools.execute('image_generate', { prompt: key })).error.code,
      ).toBe('INVALID_ARGUMENT')
    }
    values.delete('METAONTIC_MEDIA_IMAGE_API_KEY')
    expect(await health()).toBe(false)
    expect(
      (await app.tools.execute('image_generate', { prompt: '缺失' })).error
        .code,
    ).toBe('CONFIG_MISSING')
    expect((await app.testConnection()).code).toBe('CONFIG_MISSING')
    expect(network).toHaveBeenCalledTimes(6)
  } finally {
    await app.dispose()
    vi.unstubAllGlobals()
  }
})
