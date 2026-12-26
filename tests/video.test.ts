import { afterEach, expect, test, vi } from 'vitest'
import { createVideoClient } from '@metaontic/media-sdk'
import {
  createMediaApp,
  describeTools,
  presentResult,
} from '@metaontic/media-tools'
import { createConfig, videoProfile } from '@metaontic/media-shared'
import { storageAdapter } from '../apps/mcp/src/adapters/storage'
import { memoryStorage } from '../apps/dsh/src/adapters/storage-adapter'
import { createToolApprovalListener } from '../apps/dsh/src/adapters/approval'
import { getExpertProfile, videoCreationPrompt } from '@metaontic/media-prompts'
import { randomUUID } from 'node:crypto'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readFileSync } from 'node:fs'
import type { VideoGenerateInput } from '@metaontic/media-contracts'
const api = 'https://ai.bileego.com/doubao/api/v3/contents/generations/tasks'
const artifactUrl = 'https://ai.bileego.com/video?signature=private'
const key = 'mock-video-secret-value'
const input = (): VideoGenerateInput => ({
  requestId: randomUUID(),
  confirmed: true,
  model: videoProfile.models[0],
  duration: 5,
  aspectRatio: '9:16',
  resolution: '480p',
  generateAudio: false,
  prompt: '产品移动',
})
function box(type: string, ...payload: Buffer[]) {
  const content = Buffer.concat(payload),
    header = Buffer.alloc(8)
  header.writeUInt32BE(content.length + 8)
  header.write(type, 4, 'ascii')
  return Buffer.concat([header, content])
}
const bytes = Buffer.concat([
  box('ftyp', Buffer.from('isom'), Buffer.alloc(4)),
  box(
    'moov',
    box('trak', box('mdia', box('hdlr', Buffer.alloc(8), Buffer.from('vide')))),
  ),
  box('mdat', Buffer.from([1, 2, 3, 4])),
])
const fixture = readFileSync('tests/fixtures/sample-image.png')
afterEach(() => vi.unstubAllGlobals())

test('视频 SDK 使用独立渠道路径、视频凭证、首帧角色及无鉴权 MP4 下载', async () => {
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ data: { id: 'provider-1' } }))
    .mockResolvedValueOnce(
      Response.json({ id: 'provider-1', status: 'running' }),
    )
    .mockResolvedValueOnce(
      Response.json({
        id: 'provider-1',
        status: 'succeeded',
        content: { video_url: artifactUrl },
      }),
    )
    .mockResolvedValueOnce(new Response(bytes))
  vi.stubGlobal('fetch', fetcher)
  const resolve = vi.fn(async (cap: string) =>
    cap === 'video' ? key : 'image-secret',
  )
  const client = createVideoClient(async () => ({
    config: createConfig({}),
    credentials: { resolve },
  }))
  const account = await client.account()
  const args = input()
  const handle = await client.submit(
    { ...args, firstFrame: { data: fixture, mimeType: 'image/png' } },
    account,
  )
  expect(handle).toMatchObject({ id: 'provider-1', account })
  const [url, options] = fetcher.mock.calls[0]
  expect(url).toBe(api)
  expect(options.headers.Authorization).toBe('Bearer ' + key)
  expect(options.redirect).toBe('error')
  expect(JSON.parse(options.body)).toEqual({
    model: args.model,
    content: [
      { type: 'text', text: args.prompt },
      {
        type: 'image_url',
        image_url: {
          url: 'data:image/png;base64,' + fixture.toString('base64'),
        },
        role: 'first_frame',
      },
    ],
    duration: 5,
    ratio: '9:16',
    resolution: '480p',
    generate_audio: false,
    watermark: false,
  })
  expect(await client.query(handle)).toEqual({ status: 'running' })
  const result = await client.query(handle)
  expect(result).toEqual({ status: 'succeeded', bytes: new Uint8Array(bytes) })
  expect(fetcher.mock.calls[1][0]).toBe(api + '/provider-1')
  expect(fetcher.mock.calls[3][0]).toBe(artifactUrl)
  expect(fetcher.mock.calls[3][1]).not.toHaveProperty('headers')
  expect(resolve.mock.calls.every(([cap]) => cap === 'video')).toBe(true)
})

test('无授权、非法参数、缺密钥、不可用参考图均不产生付费请求', async () => {
  const fetcher = vi.fn()
  vi.stubGlobal('fetch', fetcher)
  const config = createConfig({})
  const app = await createMediaApp({
    config,
    videoClient: createVideoClient(async () => ({ config })),
    storage: memoryStorage(),
    platform: { id: 'mcp', name: 'test', version: 'test' },
    logger: console,
  })
  try {
    for (const args of [
      { ...input(), confirmed: false },
      { ...input(), duration: 16 },
      { ...input(), resolution: '1080p' },
      { ...input(), firstFrame: { url: 'file:///tmp/a.png' } },
    ]) {
      expect(await app.tools.execute('video_task_submit', args)).toMatchObject({
        success: false,
        error: { code: 'INVALID_ARGUMENT' },
      })
    }
    expect(await app.tools.execute('video_task_submit', input())).toMatchObject(
      { success: false, error: { code: 'CONFIG_MISSING' } },
    )
    expect(fetcher).not.toHaveBeenCalled()
  } finally {
    await app.dispose()
  }
})

test('同一请求并发防重、失败取件继续、重启恢复、原账户隔离及 MP4 交付', async () => {
  const root = await mkdtemp(join(tmpdir(), 'video-task-test-'))
  const delivery = join(root, 'out')
  let credential = key
  const config = createConfig(() => ({ apiKey: credential }))
  const storage = storageAdapter(join(root, 'store'), undefined, delivery)
  const create = () =>
    createMediaApp({
      config,
      videoClient: createVideoClient(async () => ({ config })),
      storage,
      platform: { id: 'mcp', name: 'test', version: 'test' },
      logger: console,
    })
  let app = await create()
  const args = input()
  let submits = 0,
    polls = 0,
    downloads = 0
  const fetcher = vi.fn(async (url: string, options: RequestInit) => {
    if (url === api) {
      submits++
      expect(options.method).toBe('POST')
      return Response.json({ id: 'provider-2' })
    }
    if (url === api + '/provider-2') {
      polls++
      if (polls === 1) return new Response('', { status: 503 })
      return Response.json({
        status: 'succeeded',
        content: { video_url: artifactUrl },
      })
    }
    if (url === artifactUrl) {
      downloads++
      return new Response(downloads === 1 ? fixture : bytes)
    }
    throw Error('unexpected request')
  })
  vi.stubGlobal('fetch', fetcher)
  const call = async (name: string, params: unknown) => {
    const result = await app.tools.execute(name, params)
    return (await presentResult(result, storage)).output
  }
  try {
    const both = await Promise.all([
      call('video_task_submit', args),
      call('video_task_submit', args),
    ])
    expect(both.every((x) => x.success)).toBe(true)
    expect(submits).toBe(1)
    expect(
      await call('video_task_submit', { ...args, prompt: '冲突' }),
    ).toMatchObject({ success: false, error: { code: 'INVALID_ARGUMENT' } })
    const task = { taskId: args.requestId }
    expect(await call('video_task_get', task)).toMatchObject({
      success: true,
      data: { status: 'running', phase: 'query_failed', retryable: true },
    })
    expect(await call('video_task_get', task)).toMatchObject({
      success: true,
      data: {
        status: 'running',
        phase: 'artifact_unavailable',
        retryable: true,
      },
    })
    await app.dispose()
    app = await create()
    const result = await call('video_task_get', task)
    expect(result).toMatchObject({
      success: true,
      data: {
        taskId: args.requestId,
        status: 'succeeded',
        video: {
          mimeType: 'video/mp4',
          size: bytes.length,
          requested: { duration: 5 },
        },
      },
    })
    expect(JSON.stringify(result)).not.toMatch(
      /provider-2|signature=|mock-video-secret-value|absolutePath|localPath/,
    )
    credential = 'another-video-account'
    expect(await call('video_task_get', task)).toMatchObject({
      success: false,
      error: { code: 'VIDEO_AUTH' },
    })
    expect(await call('video_deliver', task)).toMatchObject({
      success: false,
      error: { code: 'VIDEO_AUTH' },
    })
    expect(
      await call('media_export', {
        confirmed: true,
        items: [{ platform: 'douyin', content: { kind: 'video', ...task } }],
      }),
    ).toMatchObject({ success: false, error: { code: 'VIDEO_AUTH' } })
    credential = key
    const delivered = await call('video_deliver', task)
    expect(delivered).toMatchObject({
      success: true,
      data: {
        taskId: args.requestId,
        delivery: {
          mode: 'workspace',
          relativeFile: 'delivery/' + args.requestId + '/video.mp4',
          filename: 'video.mp4',
          size: bytes.length,
        },
      },
    })
    expect(
      await readFile(join(delivery, 'delivery', args.requestId, 'video.mp4')),
    ).toEqual(bytes)
    expect(await call('video_deliver', task)).toEqual(delivered)
    expect(await call('video_task_get', task)).toEqual(result)
    expect(submits).toBe(1)
    expect(polls).toBe(3)
    expect(downloads).toBe(2)
  } finally {
    await app.dispose()
    await rm(root, { recursive: true, force: true })
  }
})

test('提交响应丢失和渠道取消不会自动重提；只有受控 imports 首帧可上传', async () => {
  const root = await mkdtemp(join(tmpdir(), 'video-import-'))
  const storage = storageAdapter(root)
  await mkdir(join(root, 'imports'))
  await writeFile(join(root, 'imports', 'sample.png'), fixture)
  const config = createConfig({ apiKey: key })
  const app = await createMediaApp({
    config,
    storage,
    videoClient: createVideoClient(async () => ({ config })),
    platform: { id: 'mcp', name: 'test', version: 'test' },
    logger: console,
  })
  const fetcher = vi
    .fn()
    .mockRejectedValueOnce(Error('connection lost'))
    .mockResolvedValueOnce(Response.json({ task_id: 'known' }))
    .mockResolvedValueOnce(Response.json({ status: 'cancelled' }))
  vi.stubGlobal('fetch', fetcher)
  try {
    const rejected = { ...input(), firstFrame: { localPath: '../sample.png' } }
    expect(
      await app.tools.execute('video_task_submit', rejected),
    ).toMatchObject({ success: false, error: { code: 'IMAGE_IMPORT_DENIED' } })
    expect(fetcher).not.toHaveBeenCalled()
    const args = { ...input(), firstFrame: { localPath: 'sample.png' } }
    expect(await app.tools.execute('video_task_submit', args)).toMatchObject({
      success: true,
      data: { status: 'unknown', retryable: false },
    })
    expect(await app.tools.execute('video_task_submit', args)).toMatchObject({
      success: true,
      data: { status: 'unknown' },
    })
    expect(
      await app.tools.execute('video_task_get', { taskId: args.requestId }),
    ).toMatchObject({ success: true, data: { status: 'unknown' } })
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(JSON.parse(fetcher.mock.calls[0][1].body).content[1]).toMatchObject({
      role: 'first_frame',
    })
    const next = input()
    await app.tools.execute('video_task_submit', next)
    expect(
      await app.tools.execute('video_task_get', { taskId: next.requestId }),
    ).toMatchObject({ success: true, data: { status: 'cancelled' } })
    expect(fetcher).toHaveBeenCalledTimes(3)
  } finally {
    await app.dispose()
    await rm(root, { recursive: true, force: true })
  }
})

test('视频工具只加入自媒体专家，保留图文能力和审批边界', async () => {
  const writer = getExpertProfile('copywriter'),
    designer = getExpertProfile('image-designer')
  expect(writer.definition.capabilities).toEqual(['article', 'image', 'video'])
  expect(writer.prompt).toContain(videoCreationPrompt)
  expect(writer.definition.skills.map((s) => s.name)).toEqual([
    'article-writing',
    'image-creation',
    'article-illustration',
    'video-creation',
  ])
  expect(designer.definition.capabilities).toEqual(['image'])
  expect(designer.prompt).not.toContain(videoCreationPrompt)
  const approval = createToolApprovalListener()
  const allow = async () => ({ kind: 'allow' as const })
  expect(
    await approval(
      { name: 'video_task_submit', arguments: input(), agent: {} },
      allow,
    ),
  ).toHaveProperty('kind', 'ask')
  for (const name of ['video_task_get', 'video_deliver'])
    expect(await approval({ name, arguments: {}, agent: {} }, allow)).toEqual({
      kind: 'allow',
    })
  const app = await createMediaApp({
    config: createConfig({}),
    storage: memoryStorage(),
    platform: { id: 'mcp', name: 'test', version: 'test' },
    logger: console,
  })
  expect(
    describeTools(app.tools)
      .filter((t) => t.name.startsWith('video_'))
      .map((t) => t.name),
  ).toEqual(['video_task_submit', 'video_task_get', 'video_deliver'])
  await app.dispose()
})

test('旧任务可跨进程列出、收藏、搜索、恢复，历史不发网络请求且隔离原账户', async () => {
  const root = await mkdtemp(join(tmpdir(), 'video-history-'))
  let credential = key
  const config = createConfig(() => ({ apiKey: credential }))
  const storage = storageAdapter(root)
  const create = () =>
    createMediaApp({
      config,
      storage,
      videoClient: createVideoClient(async () => ({ config })),
      platform: { id: 'mcp', name: 'test', version: 'test' },
      logger: console,
    })
  const post = vi.fn(async (url: string, options: RequestInit) => {
    if (options.method === 'POST')
      return Response.json({ id: 'provider-history' })
    if (url === artifactUrl) return new Response(bytes)
    return Response.json({
      id: 'provider-history',
      status: 'succeeded',
      content: { video_url: artifactUrl },
    })
  })
  vi.stubGlobal('fetch', post)
  let app = await create()
  const task = input()
  try {
    await app.tools.execute('video_task_submit', task)
    expect(
      await app.tools.execute('media_history_list', {
        type: 'video',
        taskStatus: 'running',
      }),
    ).toMatchObject({
      data: {
        total: 1,
        items: [
          {
            taskId: task.requestId,
            status: 'running',
            phase: 'queued',
            type: 'video',
          },
        ],
      },
    })
    expect(post).toHaveBeenCalledTimes(1)
    await app.dispose()
    app = await create()
    expect(
      await app.tools.execute('media_history_get', { assetId: task.requestId }),
    ).toMatchObject({
      data: { taskId: task.requestId, requested: { duration: 5 } },
    })
    expect(
      await app.tools.execute('media_history_favorite', {
        assetId: task.requestId,
        favorite: true,
        label: '商品短片',
      }),
    ).toMatchObject({ data: { favorite: true, title: '商品短片' } })
    const got = await Promise.all(
      Array.from({ length: 3 }, () =>
        app.tools.execute('video_task_get', { taskId: task.requestId }),
      ),
    )
    expect(got.every((r) => r.success)).toBe(true)
    expect(post).toHaveBeenCalledTimes(3)
    await app.dispose()
    app = await create()
    expect(
      await app.tools.execute('media_history_search', {
        type: 'video',
        query: '商品短片',
        favorite: true,
        taskStatus: 'succeeded',
      }),
    ).toMatchObject({
      data: {
        total: 1,
        items: [
          {
            taskId: task.requestId,
            status: 'succeeded',
            phase: 'saved',
            favorite: true,
          },
        ],
      },
    })
    expect(
      await app.tools.execute('media_history_list', { type: 'image' }),
    ).toMatchObject({ data: { total: 0 } })
    credential = 'other-account'
    expect(
      await app.tools.execute('media_history_list', { type: 'video' }),
    ).toMatchObject({ data: { total: 0 } })
    expect(
      await app.tools.execute('media_history_get', { assetId: task.requestId }),
    ).toMatchObject({ success: false })
    expect(
      await app.tools.execute('media_history_favorite', {
        assetId: task.requestId,
        favorite: false,
      }),
    ).toMatchObject({ success: false })
    expect(post).toHaveBeenCalledTimes(3)
  } finally {
    await app.dispose()
    await rm(root, { recursive: true, force: true })
  }
})

test('视频渠道拒绝、查询限流、过期与不明提交分别处理，原任务不重提', async () => {
  const config = createConfig({ apiKey: key })
  const app = await createMediaApp({
    config,
    storage: memoryStorage(),
    videoClient: createVideoClient(async () => ({ config })),
    platform: { id: 'mcp', name: 'test', version: 'test' },
    logger: console,
  })
  const f = vi
    .fn()
    .mockResolvedValueOnce(new Response('', { status: 400 }))
    .mockResolvedValueOnce(Response.json({ id: 'provider-expired' }))
    .mockResolvedValueOnce(new Response('', { status: 429 }))
    .mockResolvedValueOnce(
      Response.json({ id: 'provider-expired', status: 'expired' }),
    )
    .mockRejectedValueOnce(Error('connection lost'))
  vi.stubGlobal('fetch', f)
  const rejected = input(),
    expired = input(),
    unknown = input()
  try {
    expect(
      await app.tools.execute('video_task_submit', rejected),
    ).toMatchObject({
      data: { status: 'failed', phase: 'provider_rejected', retryable: false },
    })
    expect(
      await app.tools.execute('video_task_submit', rejected),
    ).toMatchObject({ data: { phase: 'provider_rejected' } })
    await app.tools.execute('video_task_submit', expired)
    expect(
      await app.tools.execute('video_task_get', { taskId: expired.requestId }),
    ).toMatchObject({
      data: { status: 'running', phase: 'query_failed', retryAfterMs: 15000 },
    })
    expect(
      await app.tools.execute('video_task_get', { taskId: expired.requestId }),
    ).toMatchObject({
      data: { status: 'failed', phase: 'provider_expired', retryable: false },
    })
    expect(
      await app.tools.execute('video_task_get', { taskId: expired.requestId }),
    ).toMatchObject({ data: { phase: 'provider_expired' } })
    expect(await app.tools.execute('video_task_submit', unknown)).toMatchObject(
      {
        data: {
          status: 'unknown',
          phase: 'submission_unknown',
          retryable: false,
        },
      },
    )
    expect(await app.tools.execute('video_task_submit', unknown)).toMatchObject(
      { data: { status: 'unknown' } },
    )
    expect(f).toHaveBeenCalledTimes(5)
  } finally {
    await app.dispose()
  }
})
