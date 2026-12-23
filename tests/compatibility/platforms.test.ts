import { test, expect, vi, afterEach } from 'vitest'
import { randomUUID } from 'node:crypto'
import { apply, createDshApp } from 'dsh-metaontic-media'
import { createWorkBuddyApp } from '@metaontic/media-workbuddy'
import { publicTools, healthCheck } from '@metaontic/media-tools'
import { commonPrompt } from '@metaontic/media-prompts'
import { version } from '../../package.json'
import { storageAdapter } from '../../apps/workbuddy/src/adapters/storage-adapter'
import type { NativeTool } from '../../apps/dsh/src/adapters/tools'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})
test.each([true, false])(
  '双端发现、校验、执行及隔离 configured=%s',
  async (configured) => {
    const a = configured ? randomUUID() : ''
    const b = configured ? randomUUID() : ''
    const log = vi.fn()
    const stderr = vi.spyOn(process.stderr, 'write').mockReturnValue(true)
    const fetch = vi.fn(async () => Response.json({ data: [] }))
    vi.stubGlobal('fetch', fetch)
    const d = await createDshApp({
      logger: { debug: log, info: log, warn: log, error: log },
      storage: storageAdapter(),
      readConfig: () => ({ apiKey: a }),
    })
    const w = await createWorkBuddyApp({ env: { METAONTIC_API_KEY: b } })
    try {
      expect(d.prompt).toEqual({ text: commonPrompt, version })
      expect(w.prompt).toEqual(d.prompt)
      const extra = {
        ...healthCheck,
        name: 'test_discovery',
        inputSchema: healthCheck.inputSchema.extend({
          payload: healthCheck.inputSchema,
        }),
        execute: ({ payload }: { payload: Record<string, never> }) =>
          Object.keys(payload),
      }
      for (const app of [d, w]) app.tools.register(extra)
      const ds = d.adapter.list(),
        ws = w.adapter.list()
      const names = [...publicTools, extra].map((t) => t.name)
      expect(names).toContain('media_health_check')
      expect(ds.map((t) => t.name)).toEqual(names)
      expect(ws.map((t) => t.name)).toEqual(names)
      for (const [i, t] of ds.entries()) {
        expect(ws[i]).toEqual({
          name: t.name,
          description: t.description,
          inputSchema: t.parameters,
        })
        expect(t.parameters.required ?? []).toEqual(
          ws[i].inputSchema.required ?? [],
        )
      }
      const discovered = ds.find((t) => t.name === extra.name)!
      expect(discovered.parameters.required).toEqual(['payload'])
      for (const args of [{}, { payload: {} }]) {
        const value = await discovered.execute(args)
        expect(value.success).toBe('payload' in args)
        expect(
          (await w.adapter.call(extra.name, args)).structuredContent,
        ).toEqual(value)
      }
      const tool = ds.find((t) => t.name === 'media_health_check')!
      const result = await tool.execute({})
      const reply = await w.adapter.call(tool.name, {})
      const runtimeStatus = configured ? 'ready' : 'unconfigured'
      for (const [platform, value] of [
        ['dsh', result],
        ['workbuddy', reply.structuredContent],
      ]) {
        expect(value).toEqual({
          success: true,
          data: {
            platform,
            version,
            runtimeStatus,
            toolCount: names.length,
            toolContractVersion: 2,
            latestVersion: null,
            updateAvailable: null,
            versionCheckStatus: 'skipped',
            packageName:
              platform === 'dsh'
                ? 'dsh-metaontic-media'
                : 'metaontic-media-mcp',
            storageAvailable: true,
            status: runtimeStatus,
            configured,
          },
        })
      }
      expect(JSON.parse(tool.output.render({}, result)[0].text)).toEqual(result)
      expect(JSON.parse(reply.content[0].text)).toEqual(reply.structuredContent)
      for (const bad of [null, [], { extra: 1 }]) {
        const error = await tool.execute(bad)
        expect(error).toMatchObject({ error: { code: 'INVALID_ARGUMENT' } })
        expect(
          (await w.adapter.call(tool.name, bad)).structuredContent,
        ).toEqual(error)
      }
      if (configured) {
        for (const [app, key] of [
          [d, a],
          [w, b],
        ] as const) {
          app.runtime.getContext().logger.info(key)
          await app.testConnection()
          expect(fetch).toHaveBeenLastCalledWith(
            'https://ai.bileego.com/v1/models',
            expect.objectContaining({
              headers: { Authorization: 'Bearer ' + key },
            }),
          )
        }
        for (const key of [a, b])
          expect(
            JSON.stringify([
              ds,
              ws,
              result,
              reply,
              d.prompt,
              w.prompt,
              log.mock.calls,
              stderr.mock.calls,
            ]),
          ).not.toContain(key)
      }
    } finally {
      await d.dispose()
      await w.dispose()
    }
  },
)
test('DSH 插件入口注册并释放原生工具', async () => {
  const tools = new Map<string, NativeTool>()
  const dispose: Array<() => void> = []
  const listeners = new Map<string, unknown>()
  await apply({
    credentials: {
      describe: async () => ({ configured: false }),
      resolve: async () => undefined,
      set: vi.fn(),
    },
    webServer: { register: () => vi.fn() },
    effect: (setup) => dispose.push(setup()),
    on(event, listener) {
      listeners.set(event, listener)
      return vi.fn()
    },
    tools: {
      register(t) {
        tools.set(t.name, t)
        return () => tools.delete(t.name)
      },
    },
  })
  expect([...tools.keys()]).toEqual(publicTools.map((t) => t.name))
  expect(listeners.get('tools/pre-execute')).toBeTypeOf('function')
  const tool = tools.get('media_health_check')!
  expect(await tool.execute({})).toMatchObject({
    data: { platform: 'dsh', configured: false },
  })
  dispose.reverse().forEach((fn) => fn())
  expect(await tool.execute({})).toMatchObject({
    error: { code: 'RUNTIME_DISPOSED' },
  })
})
