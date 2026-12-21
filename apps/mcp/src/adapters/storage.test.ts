import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { storageAdapter } from './storage.js'

const directories: string[] = []
afterEach(async () => {
  await Promise.all(
    directories
      .splice(0)
      .map((directory) => rm(directory, { recursive: true, force: true })),
  )
})

describe('MCP storage adapter', () => {
  it('uses the configured absolute output directory outside the process cwd', async () => {
    const root = await mkdtemp(join(tmpdir(), 'metaontic-output-'))
    directories.push(root)
    const store = storageAdapter(root)
    const assetPath = await store.saveImage!(
      'aabbccdd.png',
      new Uint8Array([1, 2, 3]),
    )
    expect(assetPath).toBe(resolve(root, 'images', 'aabbccdd.png'))
    expect(await readFile(assetPath)).toEqual(Buffer.from([1, 2, 3]))
  })

  it('rejects relative configured output paths', () => {
    expect(() => storageAdapter('relative/output')).toThrow('absolute path')
  })

  it('rejects path traversal and files outside the managed image directory', async () => {
    const root = await mkdtemp(join(tmpdir(), 'metaontic-output-'))
    directories.push(root)
    const store = storageAdapter(root)
    await expect(store.read('../secret')).rejects.toThrow(
      'invalid storage path',
    )
    await expect(store.read(resolve(root, 'other.png'))).rejects.toThrow(
      'invalid asset path',
    )
  })
})
