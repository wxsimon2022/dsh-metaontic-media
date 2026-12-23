import { afterEach, expect, test, vi } from 'vitest'
import {
  mkdtemp,
  readFile,
  rm,
  symlink,
  mkdir,
  writeFile,
} from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createMediaApp, mcpResult } from '@metaontic/media-tools'
import { createConfig } from '@metaontic/media-shared'
import { storageAdapter } from '../apps/mcp/src/adapters/storage'
import { deliveryAdapter } from '../apps/mcp/src/adapters/delivery'

const dirs: string[] = []
afterEach(async () => {
  await Promise.all(
    dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })),
  )
})
async function temp() {
  const dir = await mkdtemp(join(tmpdir(), 'media-delivery-'))
  dirs.push(dir)
  return dir
}

test('按固定版本重新交付图片和嵌入实际图片的文章，不调用模型或追加版本', async () => {
  const root = await temp()
  const workspace = await temp()
  const storage = storageAdapter(root, undefined, workspace)
  const png = await readFile(
    'apps/workbuddy/experts/copywriter/assets/expert.png',
  )
  const generate = vi.fn(async () => png)
  const app = await createMediaApp({
    config: createConfig({}),
    logger: console,
    platform: { id: 'mcp', name: 'test', version: 'test' },
    storage,
    imageClient: { generate },
  })
  try {
    async function call(name: string, input: unknown) {
      const result = await app.tools.execute(name, input)
      if (!result.success) throw Error(JSON.stringify(result.error))
      return result.data as Record<string, unknown>
    }
    const generated = await call('image_generate', {
      prompt: '测试',
      aspectRatio: '1:1',
    })
    const image = (
      generated.images as { assetId: string; versionId: string; path: string }[]
    )[0]
    const ref = { assetId: image.assetId, versionId: image.versionId }
    const args = { kind: 'image', ...ref }
    const first = await call('media_deliver', args)
    const delivery = first.delivery as {
      mode: string
      relativeFile: string
      size: number
    }
    expect(delivery.mode).toBe('workspace')
    expect(await readFile(join(workspace, delivery.relativeFile))).toEqual(png)
    expect((await call('media_deliver', args)).delivery).toEqual(delivery)
    expect(await call('asset_history', { assetId: ref.assetId })).toMatchObject(
      { versions: [expect.objectContaining({ versionId: ref.versionId })] },
    )
    const protocol = await mcpResult(
      await app.tools.execute('media_deliver', args),
      storage,
    )
    expect(protocol.isError).toBe(false)
    expect(JSON.stringify(protocol.structuredContent)).not.toContain(root)
    expect(JSON.stringify(protocol.structuredContent)).not.toContain(workspace)
    for (const invalid of [
      { ...args, path: '/etc/passwd' },
      { ...args, versionId: undefined },
      { ...args, versionId: crypto.randomUUID() },
    ])
      expect((await app.tools.execute('media_deliver', invalid)).success).toBe(
        false,
      )
    const article = await call('article_compose', {
      markdown: '# 标题\n\n<!-- media:cover -->\n\n正文',
      images: [{ ...ref, slot: 'cover', alt: '封面' }],
    })
    const result = await call('media_deliver', {
      kind: 'article',
      assetId: article.assetId,
      versionId: article.versionId,
    })
    const html = await readFile(
      join(
        workspace,
        (result.delivery as { relativeFile: string }).relativeFile,
      ),
      'utf8',
    )
    expect(html).toContain('<h1>标题</h1>')
    expect(html).toContain('data:image/png;base64,' + png.toString('base64'))
    expect(html.indexOf('<img')).toBeLessThan(html.indexOf('<p>正文</p>'))
    expect(generate).toHaveBeenCalledTimes(1)
    // 即使素材仍有索引，同尺寸的篡改也不能导出。
    const changed = Buffer.from(png)
    changed[changed.length - 1] ^= 1
    await writeFile(image.path, changed)
    expect((await app.tools.execute('media_deliver', args)).success).toBe(false)
    expect(
      (
        await app.tools.execute('media_deliver', {
          kind: 'article',
          assetId: article.assetId,
          versionId: article.versionId,
        })
      ).success,
    ).toBe(false)
  } finally {
    await app.dispose()
  }
})

test('默认根交付幂等且拒绝越界、符号链接和冲突文件；自定义根不猜测宿主工作区', async () => {
  const root = await temp()
  const outside = await temp()
  const id = crypto.randomUUID()
  const stage = deliveryAdapter(root, 'default_storage')
  const data = new Uint8Array([1, 2, 3])
  const filename = 'image-v1.png'
  await expect(stage(id, '../secret', data)).rejects.toThrow()
  await expect(stage('../secret', filename, data)).rejects.toThrow()
  const result = await stage(id, filename, data)
  expect(result).toEqual({
    mode: 'default_storage',
    filename,
    relativeFile: 'delivery/' + id + '/' + filename,
    size: 3,
  })
  await expect(stage(id, filename, data)).resolves.toEqual(result)
  await expect(stage(id, filename, new Uint8Array([4, 5, 6]))).rejects.toThrow(
    'delivery conflict',
  )
  expect(await readFile(join(root, 'delivery', id, filename))).toEqual(
    Buffer.from(data),
  )
  const id2 = crypto.randomUUID()
  await symlink(outside, join(root, 'delivery', id2), 'dir')
  await expect(stage(id2, filename, data)).rejects.toThrow()
  const id3 = crypto.randomUUID()
  await mkdir(join(root, 'delivery', id3))
  await writeFile(join(outside, filename), data)
  await symlink(join(outside, filename), join(root, 'delivery', id3, filename))
  await expect(stage(id3, filename, data)).rejects.toThrow()
  expect(await storageAdapter(root).stageDelivery!(id, filename, data)).toEqual(
    { mode: 'unavailable' },
  )
  expect(() => storageAdapter(root, undefined, 'relative')).toThrow()
})
