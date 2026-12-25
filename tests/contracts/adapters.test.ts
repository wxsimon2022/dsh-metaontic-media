import { test, expect } from 'vitest'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { configAdapter as dsh } from '../../apps/dsh/src/adapters/config-adapter'
import { configAdapter as buddy } from '../../apps/workbuddy/src/adapters/config-adapter'
import {
  storageAdapter as wrap,
  memoryStorage,
} from '../../apps/dsh/src/adapters/storage-adapter'
import { storageAdapter as disk } from '../../apps/workbuddy/src/adapters/storage-adapter'
import { createDshApp } from 'dsh-metaontic-media'
import { createWorkBuddyApp } from '@metaontic/media-workbuddy'

for (const platform of ['dsh', 'workbuddy']) {
  test(platform + ' 配置规范化和拒绝非法凭证', () => {
    const config = (apiKey?: string) =>
      platform === 'dsh'
        ? dsh(() => ({ apiKey }))
        : buddy({ METAONTIC_API_KEY: apiKey })
    const key = randomUUID()
    expect(config(' ' + key + ' ').read()).toEqual({ apiKey: key })
    expect(config(key).summary()).toEqual({ configured: true })
    expect(config('  ').isConfigured()).toBe(false)
    expect(config('  ${METAONTIC_API_KEY}  ').isConfigured()).toBe(false)
    expect(config().isConfigured()).toBe(false)
    expect(() => config(key + '\n')).toThrow(
      expect.objectContaining({ code: 'INVALID_CONFIG' }),
    )
  })
  test(platform + ' 存储读写与缺失语义', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'media-store-'))
    const path = 'sample'
    const store = platform === 'dsh' ? wrap(memoryStorage()) : disk(dir)
    try {
      expect(await store.read(path)).toBeUndefined()
      for (const byte of [0, 255]) {
        await store.write(path, Uint8Array.of(byte))
        expect(await store.exists(path)).toBe(true)
        expect(Array.from((await store.read(path))!)).toEqual([byte])
      }
      await store.remove(path)
      await store.remove(path)
      expect(await store.exists(path)).toBe(false)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
  test(platform + ' 工具生命周期', async () => {
    const app =
      platform === 'dsh'
        ? await createDshApp({ logger: console, storage: disk() })
        : await createWorkBuddyApp({ env: {} })
    const adapter = app.adapter
    const name = 'media_health_check'
    const call = async (args: unknown) =>
      'call' in adapter
        ? (await adapter.call(name, args)).structuredContent
        : adapter
            .list()
            .find((t) => t.name === name)!
            .execute(args)
    expect(await call({})).toMatchObject({
      success: true,
      data: { platform, configured: false, runtimeStatus: 'unconfigured' },
    })
    expect(await call({ extra: 1 })).toMatchObject({
      success: false,
      error: { code: 'INVALID_ARGUMENT' },
    })
    await app.dispose()
    expect(adapter.list()).toEqual([])
  })
}
