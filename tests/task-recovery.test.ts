import { afterEach, expect, test, vi } from 'vitest'
import {
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
  symlink,
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createMediaApp } from '@metaontic/media-tools'
import { createConfig, MediaError } from '@metaontic/media-shared'
import type {
  ImageClient,
  StorageProvider,
  ToolResult,
} from '@metaontic/media-contracts'
import { storageAdapter as mcpStorage } from '../apps/mcp/src/adapters/storage'
import { storageAdapter as dshStorage } from '../apps/dsh/src/adapters/storage'
import { storageAdapter as buddyStorage } from '../apps/workbuddy/src/adapters/storage-adapter'

const dirs: string[] = []
afterEach(async () => {
  await Promise.all(
    dirs.splice(0).map((root) => rm(root, { recursive: true, force: true })),
  )
})
async function temp() {
  const root = await mkdtemp(join(tmpdir(), 'task-recovery-'))
  dirs.push(root)
  return root
}
const png = async () => readFile('tests/fixtures/sample-image.png')
const submit = 'image_task_submit',
  get = 'image_task_get'
type State = {
  taskId: string
  status: string
  phase: string
  retryable?: boolean
  images?: { assetId: string; versionId: string }[]
}
async function data(result: Promise<ToolResult>) {
  const value = await result
  if (!value.success) throw Error(JSON.stringify(value.error))
  return value.data as State
}
const clientFor = (partial: Partial<ImageClient> = {}): ImageClient => ({
  generate: vi.fn(async () => {
    throw Error('禁止同步计费')
  }),
  submit: vi.fn(async () => ({
    id: 'private-provider',
    account: 'private-account',
  })),
  query: vi.fn(async () => ({
    status: 'succeeded' as const,
    bytes: await png(),
  })),
  ...partial,
})
const appFor = (storage: StorageProvider, imageClient: ImageClient) =>
  createMediaApp({
    config: createConfig({ apiKey: 'mock-key-1234567' }),
    logger: console,
    platform: { id: 'mcp', name: 'test', version: 'test' },
    storage,
    imageClient,
  })
const request = () => ({
  stage: 'preview',
  requestId: crypto.randomUUID(),
  input: { prompt: '只在会话中的创作提示词', aspectRatio: '1:1' },
})

test.each([
  ['MCP', mcpStorage],
  ['DSH', dshStorage],
  ['WorkBuddy', buddyStorage],
] as const)(
  '%s 原子独占写只有一位获胜，拒绝任务记录符号链接',
  async (_, storage) => {
    const root = await temp()
    const a = storage(root),
      b = storage(root)
    const id = crypto.randomUUID(),
      path = 'image-tasks/' + id + '/started.json'
    const results = await Promise.all([
      a.writeOnce!(path, Uint8Array.of(1)),
      b.writeOnce!(path, Uint8Array.of(2)),
    ])
    expect(results.filter(Boolean)).toHaveLength(1)
    expect(Array.from((await a.read(path))!)).toEqual([results[0] ? 1 : 2])
    const other = await temp()
    await writeFile(join(other, 'secret'), 'private')
    const linked = 'image-tasks/' + id + '/submission.json'
    await symlink(join(other, 'secret'), join(root, linked))
    await expect(a.read(linked)).rejects.toThrow()
    expect(await a.writeOnce!(linked, Uint8Array.of(3))).toBe(false)
    expect(await readFile(join(other, 'secret'), 'utf8')).toBe('private')
  },
)

test('同一请求跨实例并发、重启及响应丢失，最多提交一次；请求号不能用于不同内容', async () => {
  const root = await temp()
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  let accepted!: () => void
  const entered = new Promise<void>((resolve) => {
    accepted = resolve
  })
  const client = clientFor({
    submit: vi.fn(async () => {
      accepted()
      await gate
      return { id: 'private-provider', account: 'private-account' }
    }),
  })
  const a = await appFor(mcpStorage(root), client)
  const b = await appFor(mcpStorage(root), client)
  const args = request()
  try {
    const first = data(a.tools.execute(submit, args))
    await entered
    const same = await data(b.tools.execute(submit, args))
    expect(same).toMatchObject({
      taskId: args.requestId,
      status: 'running',
      phase: 'submitting',
    })
    expect(
      await b.tools.execute(submit, {
        ...args,
        input: { ...args.input, prompt: '另一张' },
      }),
    ).toMatchObject({ success: false, error: { code: 'INVALID_ARGUMENT' } })
    release()
    expect(await first).toMatchObject({
      taskId: args.requestId,
      phase: 'queued',
    })
    await a.dispose()
    expect(await data(b.tools.execute(submit, args))).toMatchObject({
      taskId: args.requestId,
      status: 'running',
    })
    expect(client.submit).toHaveBeenCalledTimes(1)
    const started = await readFile(
      join(root, 'image-tasks', args.requestId, 'started.json'),
      'utf8',
    )
    expect(started).not.toContain(args.input.prompt)
    expect(started).not.toContain('mock-key')
  } finally {
    release()
    await b.dispose()
    await a.dispose()
  }
})

test('提交响应丢失或句柄未落盘时保留原任务号，禁止重新计费', async () => {
  const root = await temp()
  const client = clientFor({
    submit: vi.fn(async () => {
      throw new MediaError('IMAGE_TIMEOUT')
    }),
  })
  const args = request()
  const a = await appFor(mcpStorage(root), client)
  try {
    expect(await data(a.tools.execute(submit, args))).toMatchObject({
      taskId: args.requestId,
      status: 'unknown',
      phase: 'submission_unknown',
      retryable: false,
    })
  } finally {
    await a.dispose()
  }
  const b = await appFor(mcpStorage(root), client)
  try {
    expect(await data(b.tools.execute(submit, args))).toMatchObject({
      taskId: args.requestId,
      status: 'unknown',
    })
    expect(
      await data(b.tools.execute(get, { taskId: args.requestId })),
    ).toMatchObject({ status: 'unknown', retryable: false })
    expect(client.submit).toHaveBeenCalledTimes(1)
    expect(client.query).not.toHaveBeenCalled()
  } finally {
    await b.dispose()
  }

  const failed = request()
  const store = mcpStorage(root)
  const c = await appFor(
    {
      ...store,
      async writeOnce(path, bytes) {
        if (path.endsWith('/submission.json')) throw Error('disk full')
        return store.writeOnce!(path, bytes)
      },
    },
    clientFor(),
  )
  try {
    expect(await data(c.tools.execute(submit, failed))).toMatchObject({
      taskId: failed.requestId,
      status: 'unknown',
    })
  } finally {
    await c.dispose()
  }
})

test('查询异常与素材下载异常可继续取件；已保存素材但结果日志写失败后并发恢复不追加版本', async () => {
  const root = await temp()
  const storage = mcpStorage(root)
  // 独立 mock 明确区分查询失败、取件失败与真正成功。
  const fetchTask: NonNullable<ImageClient['query']> = vi
    .fn()
    .mockRejectedValueOnce(new MediaError('IMAGE_TIMEOUT'))
    .mockRejectedValueOnce(
      new MediaError('IMAGE_UNKNOWN', undefined, { artifactPending: true }),
    )
    .mockResolvedValue({ status: 'succeeded', bytes: await png() })
  const client = clientFor({ query: fetchTask })
  const args = request()
  let failedWrite = false
  const a = await appFor(
    {
      ...storage,
      async writeOnce(path, bytes) {
        if (path.endsWith('/result.json') && !failedWrite) {
          failedWrite = true
          throw Error('simulated crash before result commit')
        }
        return storage.writeOnce!(path, bytes)
      },
    },
    client,
  )
  try {
    await data(a.tools.execute(submit, args))
    expect(
      await data(a.tools.execute(get, { taskId: args.requestId })),
    ).toMatchObject({
      status: 'running',
      phase: 'query_failed',
      retryable: true,
    })
    expect(
      await data(a.tools.execute(get, { taskId: args.requestId })),
    ).toMatchObject({ status: 'running', phase: 'artifact_unavailable' })
    expect(
      await data(a.tools.execute(get, { taskId: args.requestId })),
    ).toMatchObject({ status: 'running', phase: 'save_failed' })
    expect(failedWrite).toBe(true)
  } finally {
    await a.dispose()
  }
  const before = (await readdir(join(root, 'images'))).sort()
  expect(before).toHaveLength(2)
  // v2 不再依赖旧版取件锁；即使残留同名文件也不抢锁或重新请求模型。
  await writeFile(
    join(root, 'image-tasks', args.requestId, 'collect.json'),
    '{}',
  )
  const b = await appFor(mcpStorage(root), client)
  const c = await appFor(mcpStorage(root), client)
  try {
    const [first, second] = await Promise.all([
      data(b.tools.execute(get, { taskId: args.requestId })),
      data(c.tools.execute(get, { taskId: args.requestId })),
    ])
    expect(first.status).toBe('succeeded')
    expect(second.images).toEqual(first.images)
    expect((await readdir(join(root, 'images'))).sort()).toEqual(before)
    const history = await b.tools.execute('asset_history', {
      assetId: first.images![0].assetId,
    })
    expect(history).toMatchObject({
      success: true,
      data: {
        versions: [
          expect.objectContaining({ versionId: first.images![0].versionId }),
        ],
      },
    })
    expect(fetchTask).toHaveBeenCalledTimes(3)
    expect(client.submit).toHaveBeenCalledTimes(1)
    expect(JSON.stringify(first)).not.toMatch(
      /private-provider|private-account/,
    )
  } finally {
    await b.dispose()
    await c.dispose()
  }
})

test('旧版遗留取件锁不抢占，已经明确失败的任务不重复查询或提交', async () => {
  const root = await temp(),
    client = clientFor({
      query: vi.fn(async () => ({ status: 'failed' as const })),
    })
  const app = await appFor(mcpStorage(root), client)
  try {
    const legacy = request()
    await data(app.tools.execute(submit, legacy))
    await writeFile(
      join(root, 'image-tasks', legacy.requestId, 'started.json'),
      JSON.stringify({ stage: 'preview' }),
    )
    await writeFile(
      join(root, 'image-tasks', legacy.requestId, 'collect.json'),
      '{}',
    )
    expect(
      await data(app.tools.execute(get, { taskId: legacy.requestId })),
    ).toMatchObject({ status: 'unknown', phase: 'legacy_recovery_blocked' })
    expect(client.query).not.toHaveBeenCalled()
    const args = request()
    await data(app.tools.execute(submit, args))
    expect(
      await data(app.tools.execute(get, { taskId: args.requestId })),
    ).toMatchObject({ status: 'failed', phase: 'provider_failed' })
    expect(
      await data(app.tools.execute(get, { taskId: args.requestId })),
    ).toMatchObject({ status: 'failed' })
    expect(await data(app.tools.execute(submit, args))).toMatchObject({
      status: 'failed',
    })
    expect(client.query).toHaveBeenCalledTimes(1)
    expect(client.submit).toHaveBeenCalledTimes(2)
  } finally {
    await app.dispose()
  }
})

test('手机重连同一电脑后按原请求取件，换会话工作区补发相同附件，不重提或再查询渠道', async () => {
  const root = await temp()
  const args = request()
  const query = vi
    .fn()
    .mockResolvedValueOnce({ status: 'running' })
    .mockResolvedValue({ status: 'succeeded', bytes: await png() })
  const client = clientFor({ query })
  const first = await appFor(mcpStorage(root), client)
  const lookup = { taskId: args.requestId }
  try {
    await data(first.tools.execute(submit, args))
    expect(await data(first.tools.execute(get, lookup))).toMatchObject({
      status: 'running',
      retryable: true,
    })
  } finally {
    await first.dispose()
  }
  async function collect() {
    const workspace = await temp()
    const app = await appFor(mcpStorage(root, undefined, workspace), client)
    try {
      const result = await data(app.tools.execute(get, lookup))
      expect(result.status).toBe('succeeded')
      const { assetId, versionId } = result.images![0]
      const file = await app.tools.execute('media_deliver', {
        kind: 'image',
        assetId,
        versionId,
      })
      if (!file.success) throw Error(JSON.stringify(file.error))
      const { delivery } = file.data as {
        delivery: { mode: string; relativeFile: string; size: number }
      }
      expect(delivery.mode).toBe('workspace')
      const bytes = await readFile(join(workspace, delivery.relativeFile))
      expect(bytes.length).toBeGreaterThan(0)
      expect(bytes.length).toBe(delivery.size)
      return { assetId, versionId, bytes }
    } finally {
      await app.dispose()
    }
  }
  const original = await collect()
  expect(await collect()).toEqual(original)
  expect(client.submit).toHaveBeenCalledTimes(1)
  expect(query).toHaveBeenCalledTimes(2)
})
