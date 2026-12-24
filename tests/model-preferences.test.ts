import { afterEach, test, expect, vi } from 'vitest'
import * as fs from 'node:fs/promises'
import { readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { createWorkBuddyApp } from '@metaontic/media-workbuddy'
import { createDshApp } from 'dsh-metaontic-media'
import {
  imageRegistry,
  filePreferences,
  videoRegistry,
} from '@metaontic/media-shared'
import {
  checkImageOperation,
  checkImageSize,
  findImageModel,
  resolveImageModel,
} from '@metaontic/media-core'
import { memoryStorage } from '../apps/dsh/src/adapters/storage-adapter'
import { apply } from '../apps/dsh/src/bootstrap/settings-route'
import { defaults } from '../apps/dsh/src/settings'
import { settingsAction } from '../apps/dsh/src/adapters/credentials'
import type { PreferencesProvider } from '@metaontic/media-contracts'

const pro = 'doubao-seedream-5-0-pro-260628',
  newer = 'doubao-seedream-5-5-261028'
const key = randomUUID()
const storage = () => memoryStorage()
function memory() {
  let value: string | null = null
  let video: string | null = null
  return {
    readImageModel: async () => value,
    readVideoModel: async () => video,
    setVideoModel: vi.fn(async (next: string | null) => {
      video = next
    }),
    setImageModel: vi.fn(async (next: string | null) => {
      value = next
    }),
  }
}
const app = (preferences: PreferencesProvider) =>
  createWorkBuddyApp({
    env: { METAONTIC_API_KEY: key },
    storage: storage(),
    preferences,
  })
const get = 'media_preferences_get',
  set = 'media_preferences_set',
  list = 'media_model_list'
afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

test('离线筛选、无偏好、幂等保存、清除及敏感字段拒绝', async () => {
  const network = vi.fn()
  vi.stubGlobal('fetch', network)
  const pref = memory()
  const a = await app(pref)
  expect(await a.tools.execute(get)).toMatchObject({
    data: { model: newer, modelSource: 'system', userDefault: null },
  })
  const result = await a.tools.execute(list, {
    type: 'image',
    operation: 'edit',
  })
  expect(result).toMatchObject({
    data: {
      models: [
        { id: pro, accountVisibility: 'unverified' },
        { id: newer, enabled: true },
      ],
    },
  })
  expect(JSON.stringify(result)).not.toContain(key)
  expect(await a.tools.execute(list, { type: 'video' })).toMatchObject({
    data: {
      models: [
        { displayName: 'Seedance 2.0 Mini' },
        { displayName: 'Seedance 2.0 Fast' },
      ],
    },
  })
  for (const imageModel of ['seedream 5.5', newer, '5.5']) {
    expect(await a.tools.execute(set, { imageModel })).toMatchObject({
      data: { model: newer, modelSource: 'user' },
    })
  }
  expect(pref.setImageModel).toHaveBeenCalledTimes(1)
  for (const bad of [
    {},
    { imageModel: pro, apiKey: key },
    { imageModel: null, baseURL: 'bad' },
    { imageModel: 'missing' },
  ]) {
    expect((await a.tools.execute(set, bad)).success).toBe(false)
  }
  expect(await a.tools.execute(set, { imageModel: 'Seedream' })).toMatchObject({
    error: { code: 'MODEL_AMBIGUOUS' },
  })
  expect(await pref.readImageModel()).toBe(newer)
  expect(await a.tools.execute(set, { imageModel: null })).toMatchObject({
    data: { modelSource: 'system', model: newer },
  })
  expect(network).not.toHaveBeenCalled()
  await a.dispose()
})

test('禁止失效型号回退，允许显式覆盖、重置及写入失败提示', async () => {
  const pref = memory()
  await pref.setImageModel('retired')
  const a = await app(pref)
  expect(
    await a.tools.execute('image_generate', { prompt: '景色' }),
  ).toMatchObject({ error: { code: 'INVALID_ARGUMENT' } })
  expect(await a.tools.execute(get)).toMatchObject({
    error: { code: 'MODEL_UNKNOWN' },
  })
  expect((await resolveImageModel(pref, '5.5')).selected.model).toBe(newer)
  pref.setImageModel.mockRejectedValueOnce(Error(key))
  const failure = await a.tools.execute(set, { imageModel: null })
  expect(failure).toMatchObject({ error: { code: 'PREFERENCES_WRITE_FAILED' } })
  expect(JSON.stringify(failure)).not.toContain(key)
  expect(await a.tools.execute(set, { imageModel: null })).toMatchObject({
    data: { model: newer },
  })
  await a.dispose()
})

test('停用、禁用编辑、参考数量、比例和清晰度均不能绕过', () => {
  const m = imageRegistry[0]
  expect(() => findImageModel(m.id, [{ ...m, enabled: false }])).toThrow()
  expect(() =>
    checkImageOperation({ ...m, operations: ['generate'] }, 1),
  ).toThrow()
  expect(() => checkImageOperation(m, 5)).toThrow()
  for (const override of [
    { supportedResolutions: [] },
    { supportedAspectRatios: [] },
    { supportedSizes: [] },
  ]) {
    expect(() =>
      checkImageSize(
        { ...m, capabilities: { ...m.capabilities, ...override } },
        '1:1',
        '1K',
        '1024x1024',
      ),
    ).toThrow()
  }
})

test('DSH 设置和工具双向共享同一个偏好槽，保留其他设置和凭证', async () => {
  let global = { ...defaults, pollIntervalMs: 7000 }
  const unit = {
    loadAll: async () => ({ global }),
    setGlobal: vi.fn(async (next: typeof global) => {
      global = next
    }),
    close: async () => {},
  }
  const credentials = {
    resolve: async () => ({ value: key }),
    describe: async () => ({ configured: true, writable: true }),
    set: vi.fn(),
  }
  const route = apply({
    storage: { backend: { get: () => ({ kv: { open: async () => unit } }) } },
    credentials,
    webServer: { register: () => () => {} },
    effect: (fn) => {
      fn()
    },
  })
  const a = await createDshApp({
    ...route,
    credentials,
    storage: storage(),
    logger: console,
  })
  const b = await app(memory())
  for (const server of [a, b]) {
    expect(
      await server.tools.execute(set, { imageModel: '5.5' }),
    ).toMatchObject({ data: { model: newer, modelSource: 'user' } })
  }
  const status = await settingsAction(credentials, 'status', undefined, unit)
  expect(status.value).toMatchObject({
    imageModel: newer,
    pollIntervalMs: 7000,
  })
  expect(JSON.stringify(global)).not.toContain(key)
  expect(await a.tools.execute(get)).toEqual(await b.tools.execute(get))
  await settingsAction(credentials, 'save', undefined, unit, {
    value: { ...global, imageModel: pro },
    keys: {},
  })
  expect(await a.tools.execute(get)).toMatchObject({
    data: { model: pro, modelSource: 'user' },
  })
  expect(await a.tools.execute(set, { imageModel: null })).toMatchObject({
    data: { modelSource: 'system' },
  })
  expect(credentials.set).not.toHaveBeenCalled()
  await a.dispose()
  await b.dispose()
})

test('并发写入只出现完整偏好，跨实例保留，其他用户隔离，不写凭证', async () => {
  const home = await fs.mkdtemp(join(tmpdir(), 'media-prefs-'))
  try {
    const provider = () => filePreferences(home, join, fs)
    const a = await app(provider())
    await a.tools.execute(set, { imageModel: '5.5' })
    await a.dispose()
    expect(await provider().readImageModel()).toBe(newer)
    await Promise.all(
      Array.from({ length: 24 }, async (_, i) => {
        await provider().setImageModel(i % 2 ? newer : pro)
        expect([newer, pro]).toContain(await provider().readImageModel())
      }),
    )
    const dir = join(home, '.metaontic-media')
    expect(await fs.readdir(dir)).toEqual(['preferences.json'])
    expect(
      JSON.parse(await fs.readFile(join(dir, 'preferences.json'), 'utf8')),
    ).toEqual({
      schemaVersion: 1,
      imageModel: await provider().readImageModel(),
    })
    expect(
      await filePreferences(join(home, 'other'), join, fs).readImageModel(),
    ).toBeNull()
    await fs.writeFile(join(dir, 'preferences.json'), '{"schemaVersion":2}')
    await expect(provider().readImageModel()).rejects.toThrow()
  } finally {
    await fs.rm(home, { recursive: true, force: true })
  }
})

test('Mock 渠道最终 ID、素材版本、临时编辑及同组多张保持模型选择', async () => {
  vi.useFakeTimers()
  const png = readFileSync('tests/fixtures/sample-image.png')
  const posted: string[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit) => {
      if (init.method === 'POST') {
        posted.push(JSON.parse(String(init.body)).model)
        return Response.json({ task_id: 'job' })
      }
      if (url.endsWith('/artifacts'))
        return Response.json({
          artifacts: [
            { type: 'image', content_url: 'https://ai.bileego.com/image' },
          ],
        })
      if (url.endsWith('/image')) return new Response(png)
      return Response.json({ status: 'completed' })
    }),
  )
  const a = await app(memory())
  async function run(
    model: string,
    modelSource: string,
    input: Record<string, unknown> = {},
  ) {
    const pending = a.tools.execute(
      input.images ? 'image_edit' : 'image_generate',
      { prompt: '民勤风景', ...input },
    )
    await vi.advanceTimersByTimeAsync(4000)
    const result = await pending
    expect(result).toMatchObject({
      success: true,
      data: {
        model,
        modelSource,
        images: [{ model, modelSource, parameters: { model } }],
      },
    })
    if (!result.success) throw Error(result.error.code)
    return (result.data as { images: { assetId: string }[] }).images[0].assetId
  }
  const assetId = await run(newer, 'system')
  await run(newer, 'system', { images: [{ assetId }] })
  await a.tools.execute(set, { imageModel: '5.0 Pro' })
  await run(pro, 'user')
  await run(newer, 'explicit', { images: [{ assetId }], model: '5.5' })
  expect(await a.tools.execute(get)).toMatchObject({ data: { model: pro } })
  await run(pro, 'user')
  expect(posted).toEqual([newer, newer, pro, newer, pro])
  await a.dispose()
})

test('视频模型偏好与图片独立，显式视频账户核验不调用生成', async () => {
  const pref = memory()
  const a = await app(pref)
  try {
    expect(await a.tools.execute(get, { type: 'video' })).toMatchObject({
      data: { videoModel: videoRegistry[0].id, modelSource: 'system' },
    })
    expect(await a.tools.execute(set, { videoModel: 'Fast' })).toMatchObject({
      data: { videoModel: videoRegistry[1].id, modelSource: 'user' },
    })
    expect(await a.tools.execute(get)).toMatchObject({
      data: { model: newer, modelSource: 'system' },
    })
    expect(
      await a.tools.execute(set, { videoModel: 'Fast', imageModel: '5.5' }),
    ).toMatchObject({ success: false })
    expect(await a.tools.execute(set, { videoModel: 'retired' })).toMatchObject(
      { success: false, error: { code: 'MODEL_UNKNOWN' } },
    )
    expect(await a.tools.execute(set, { videoModel: null })).toMatchObject({
      data: { videoModel: videoRegistry[0].id, modelSource: 'system' },
    })
  } finally {
    await a.dispose()
  }

  const checks = vi.fn(async (_url: string, request: RequestInit) => {
    expect(request.method).toBe('GET')
    expect((request.headers as Record<string, string>).Authorization).toBe(
      'Bearer video-only-key',
    )
    return Response.json({ data: [{ id: videoRegistry[1].id }] })
  })
  vi.stubGlobal('fetch', checks)
  const dsh = await createDshApp({
    storage: storage(),
    logger: console,
    preferences: async () => ({
      ...defaults,
      imageUseVideoKey: false,
      model: videoRegistry[1].id,
    }),
    credentials: {
      resolve: async (ref) =>
        ref === 'METAONTIC_API_KEY' ? { value: 'video-only-key' } : undefined,
      describe: async () => ({ configured: true }),
      set: vi.fn(),
    },
  })
  try {
    expect(await dsh.tools.execute(get, { type: 'video' })).toMatchObject({
      data: { videoModel: videoRegistry[1].id, modelSource: 'user' },
    })
    expect(await dsh.tools.execute('media_connection_test')).toMatchObject({
      data: { code: 'CONFIG_MISSING' },
    })
    expect(
      await dsh.tools.execute('media_connection_test', { type: 'video' }),
    ).toMatchObject({ data: { code: 'SUCCESS' } })
    expect(
      await dsh.tools.execute(list, {
        type: 'video',
        operation: 'image-to-video',
        checkAvailability: true,
      }),
    ).toMatchObject({
      data: {
        availabilityStatus: 'checked',
        models: [
          { accountVisibility: 'not_listed' },
          { accountVisibility: 'visible', invocationVerified: false },
        ],
      },
    })
    expect(checks).toHaveBeenCalledTimes(2)
  } finally {
    await dsh.dispose()
  }
})

test('视频偏好独立落盘、DSH 设置双向共享，历史图片配置不变', async () => {
  const home = await fs.mkdtemp(join(tmpdir(), 'media-video-prefs-'))
  try {
    const provider = () => filePreferences(home, join, fs)
    await Promise.all([
      provider().setImageModel(pro),
      provider().setVideoModel!(videoRegistry[1].id),
    ])
    expect(await provider().readImageModel()).toBe(pro)
    expect(await provider().readVideoModel!()).toBe(videoRegistry[1].id)
    expect(
      await filePreferences(join(home, 'another'), join, fs).readVideoModel!(),
    ).toBeNull()
    let global = { ...defaults, imageModel: pro, model: videoRegistry[1].id }
    const unit = {
      loadAll: async () => ({ global }),
      setGlobal: async (next: typeof global) => {
        global = next
      },
      close: async () => {},
    }
    const route = apply({
      storage: { backend: { get: () => ({ kv: { open: async () => unit } }) } },
      credentials: {
        resolve: async () => ({ value: key }),
        describe: async () => ({ configured: true }),
        set: vi.fn(),
      },
      webServer: { register: () => () => {} },
      effect: (fn) => {
        fn()
      },
    })
    const dsh = await createDshApp({
      ...route,
      storage: storage(),
      logger: console,
    })
    try {
      expect(await dsh.tools.execute(get, { type: 'video' })).toMatchObject({
        data: { videoModel: videoRegistry[1].id },
      })
      expect(
        await dsh.tools.execute(set, { videoModel: 'Mini' }),
      ).toMatchObject({
        data: { videoModel: videoRegistry[0].id, modelSource: 'user' },
      })
      expect(global).toMatchObject({
        model: videoRegistry[0].id,
        videoModelExplicit: true,
        imageModel: pro,
      })
      await dsh.tools.execute(set, { videoModel: null })
      expect(global).toMatchObject({
        model: videoRegistry[0].id,
        videoModelExplicit: false,
        imageModel: pro,
      })
    } finally {
      await dsh.dispose()
    }
  } finally {
    await fs.rm(home, { recursive: true, force: true })
  }
})
