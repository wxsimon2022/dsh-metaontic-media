import { version as projectVersion } from '../package.json'
import { test, expect, vi } from 'vitest'
import { randomUUID } from 'node:crypto'
import { createDshApp } from 'dsh-metaontic-media'
import { createWorkBuddyApp } from '@metaontic/media-workbuddy'
import { MediaRuntime } from '@metaontic/media-core'
import { healthCheck, ToolRegistry } from '@metaontic/media-tools'
import { createConfig, MediaError } from '@metaontic/media-shared'
import type {
  RuntimeContext,
  StorageProvider,
  ToolDefinition,
} from '@metaontic/media-contracts'

const baseUrl = 'https://example.invalid'
function fixture(apiKey: string | undefined = randomUUID()) {
  const files = new Map<string, Uint8Array>()
  const storage: StorageProvider = {
    async read(path) {
      return files.get(path)
    },
    async write(path, data) {
      files.set(path, data)
    },
    async exists(path) {
      return files.has(path)
    },
    async remove(path) {
      files.delete(path)
    },
  }
  const log = vi.fn()
  const logger = { debug: log, info: log, warn: log, error: log }
  const dispose = vi.fn()
  const readConfig = () => ({ apiKey })
  const context: RuntimeContext = {
    platform: { id: 'dsh', name: 'DSH', version: '1' },
    config: createConfig(readConfig()),
    logger,
    storage,
    dispose,
  }
  return { context, host: { readConfig, logger, storage, dispose }, log }
}
const tool: ToolDefinition<string, string> = {
  name: 'echo',
  description: '回显',
  inputSchema: {
    safeParse(value) {
      return typeof value === 'string'
        ? { success: true, data: value }
        : { success: false }
    },
  },
  async execute(value) {
    return value
  },
}
test('运行时状态与重复初始化', async () => {
  const { context } = fixture()
  const runtime = new MediaRuntime(context)
  expect(runtime.getStatus()).toBe('created')
  expect(() => runtime.getContext()).toThrow(MediaError)
  const pending = runtime.initialize()
  expect(runtime.getStatus()).toBe('initializing')
  await expect(runtime.initialize()).rejects.toMatchObject({
    code: 'RUNTIME_NOT_READY',
  })
  await pending
  await runtime.initialize()
  expect(runtime.getStatus()).toBe('ready')
  expect(runtime.getContext()).toBe(context)
  await runtime.dispose()
  await runtime.dispose()
  expect(context.dispose).toHaveBeenCalledOnce()
  expect(runtime.getStatus()).toBe('disposed')
  expect(() => runtime.getContext()).toThrow(MediaError)
  await expect(runtime.initialize()).rejects.toMatchObject({
    code: 'RUNTIME_DISPOSED',
  })
})
test('初始化过程中销毁不会复活', async () => {
  const runtime = new MediaRuntime(fixture().context)
  const pending = runtime.initialize()
  await runtime.dispose()
  await expect(pending).rejects.toMatchObject({ code: 'RUNTIME_DISPOSED' })
  expect(runtime.getStatus()).toBe('disposed')
})
test('配置读取异常进入失败状态', async () => {
  const { context } = fixture()
  context.config.isConfigured = () => {
    throw Error('读取失败')
  }
  const runtime = new MediaRuntime(context)
  await expect(runtime.initialize()).rejects.toMatchObject({
    code: 'INVALID_CONFIG',
  })
  expect(runtime.getStatus()).toBe('failed')
})
test('注册、异步执行、查询与注销', async () => {
  const app = await createDshApp(fixture().host)
  const { tools } = app
  tools.register(tool)
  expect(tools.has('echo')).toBe(true)
  expect(tools.get('echo')).toBe(tool)
  expect(tools.list().map((t) => t.name)).toEqual([
    'media_health_check',
    'media_connection_test',
    'image_generate',
    'image_edit',
    'image_inspect',
    'image_task_submit',
    'image_task_get',
    'article_compose',
    'article_history',
    'article_get',
    'article_restore',
    'article_image_replace',
    'asset_history',
    'asset_get',
    'asset_restore',
    'media_model_list',
    'media_preferences_get',
    'media_preferences_set',
    'media_history_list',
    'media_history_search',
    'media_history_get',
    'media_history_favorite',
    'media_deliver',
    'video_task_submit',
    'video_task_get',
    'video_deliver',
    'media_profile',
    'media_project',
    'media_plan',
    'media_compare',
    'media_export',
    'image_design',
    'echo',
  ])
  expect(() => tools.register(tool)).toThrow(
    expect.objectContaining({ code: 'TOOL_ALREADY_REGISTERED' }),
  )
  expect(await tools.execute('echo', 'ok')).toEqual({
    success: true,
    data: 'ok',
  })
  expect(await tools.execute('echo', 12)).toMatchObject({
    success: false,
    error: { code: 'INVALID_ARGUMENT' },
  })
  expect(tools.unregister('echo')).toBe(true)
  expect(await tools.execute('echo')).toMatchObject({
    success: false,
    error: { code: 'TOOL_NOT_FOUND' },
  })
  tools.clear()
  expect(tools.list()).toEqual([])
  await app.dispose()
})
test('未初始化时注册表拒绝执行', async () => {
  const registry = new ToolRegistry(new MediaRuntime(fixture().context))
  registry.register(healthCheck)
  expect(await registry.execute(healthCheck.name)).toMatchObject({
    error: { code: 'RUNTIME_NOT_READY' },
  })
})
test('同平台实例配置、存储及注册表相互隔离', async () => {
  const a = await createDshApp(fixture().host)
  const b = await createDshApp(fixture('').host)
  a.tools.register(tool)
  expect(b.tools.has(tool.name)).toBe(false)
  expect(a.runtime.getStatus()).toBe('ready')
  expect(b.runtime.getStatus()).toBe('unconfigured')
  const storage = a.runtime.getContext().storage
  await storage.write('x', new Uint8Array([1]))
  expect(await storage.read('x')).toEqual(new Uint8Array([1]))
  expect(await b.runtime.getContext().storage.exists('x')).toBe(false)
  await storage.remove('x')
  expect(await storage.exists('x')).toBe(false)
  await a.dispose()
  expect(b.runtime.getStatus()).toBe('unconfigured')
  await b.dispose()
})
test('双端共享工具，未配置仍可检查，释放后拒绝执行', async () => {
  const a = await createDshApp(fixture().host)
  const b = await createWorkBuddyApp({ env: { METAONTIC_BASE_URL: baseUrl } })
  expect(a.tools.get(healthCheck.name)).toBe(b.tools.get(healthCheck.name))
  expect(await a.tools.execute(healthCheck.name)).toEqual({
    success: true,
    data: {
      platform: 'dsh',
      version: projectVersion,
      configured: true,
      status: 'ready',
      runtimeStatus: 'ready',
      toolCount: 32,
      toolContractVersion: 6,
      latestVersion: null,
      updateAvailable: null,
      versionCheckStatus: 'skipped',
      packageName: 'dsh-metaontic-media',
      storageAvailable: true,
    },
  })
  expect(await b.tools.execute(healthCheck.name)).toEqual({
    success: true,
    data: {
      platform: 'workbuddy',
      version: projectVersion,
      configured: false,
      status: 'unconfigured',
      runtimeStatus: 'unconfigured',
      toolCount: 32,
      toolContractVersion: 6,
      latestVersion: null,
      updateAvailable: null,
      versionCheckStatus: 'skipped',
      packageName: 'metaontic-media-mcp',
      storageAvailable: true,
    },
  })
  expect(
    await a.tools.execute(healthCheck.name, { extra: true }),
  ).toMatchObject({ error: { code: 'INVALID_ARGUMENT' } })
  for (const app of [a, b]) {
    await app.dispose()
    expect(app.tools.list()).toHaveLength(0)
    expect(await app.tools.execute(healthCheck.name)).toMatchObject({
      error: { code: 'RUNTIME_DISPOSED' },
    })
  }
})
test('错误、日志、配置摘要与工具结果均不暴露凭证', async () => {
  const key: string = randomUUID()
  const { host, log } = fixture(key)
  const app = await createDshApp(host)
  const ctx = app.runtime.getContext()
  for (const level of ['debug', 'info', 'warn', 'error'] as const)
    ctx.logger[level]('value ' + key)
  expect(log).toHaveBeenCalledTimes(4)
  expect(JSON.stringify(log.mock.calls)).not.toContain(key)
  expect(JSON.stringify(ctx.config.summary())).not.toContain(key)
  app.tools.register({
    ...tool,
    execute() {
      throw Error(key)
    },
  })
  const failure = await app.tools.execute('echo', 'ok')
  expect(failure).toMatchObject({
    success: false,
    error: { code: 'TOOL_EXECUTION_FAILED' },
  })
  expect(JSON.stringify(failure)).not.toContain(key)
  app.tools.register({
    ...tool,
    name: 'leak',
    execute: () => ({ nested: key }),
  })
  expect(await app.tools.execute('leak', 'ok')).toMatchObject({
    success: false,
    error: { code: 'TOOL_EXECUTION_FAILED' },
  })
  await app.dispose()
})
test('WorkBuddy 配置快照和 stderr 日志', async () => {
  const key: string = randomUUID()
  const env = { METAONTIC_BASE_URL: baseUrl, METAONTIC_API_KEY: key }
  const app = await createWorkBuddyApp({ env })
  env.METAONTIC_API_KEY = ''
  const stderr = vi.spyOn(process.stderr, 'write').mockReturnValue(true)
  const stdout = vi.spyOn(process.stdout, 'write').mockReturnValue(true)
  try {
    app.runtime.getContext().logger.info(key)
    expect(stderr).toHaveBeenCalledOnce()
    expect(JSON.stringify(stderr.mock.calls)).not.toContain(key)
    expect(stdout).not.toHaveBeenCalled()
    expect(app.runtime.getStatus()).toBe('ready')
  } finally {
    stderr.mockRestore()
    stdout.mockRestore()
    await app.dispose()
  }
})
test('配置缺失和无效配置分别处理，初始化失败释放资源', async () => {
  const dispose = vi.fn()
  const app = await createWorkBuddyApp({ env: {}, dispose })
  expect(app.runtime.getStatus()).toBe('unconfigured')
  expect(app.runtime.getContext().config.summary()).toEqual({
    configured: false,
  })
  await app.dispose()
  await expect(
    createWorkBuddyApp({ env: { METAONTIC_API_KEY: 'invalid key' }, dispose }),
  ).rejects.toMatchObject({ code: 'INVALID_CONFIG' })
  expect(dispose).toHaveBeenCalledOnce()
})
test('执行期间释放后结果不可继续使用', async () => {
  const app = await createDshApp(fixture().host)
  app.tools.register({
    ...tool,
    async execute(input) {
      await app.dispose()
      return input
    },
  })
  expect(await app.tools.execute('echo', 'ok')).toMatchObject({
    success: false,
    error: { code: 'RUNTIME_DISPOSED' },
  })
})
