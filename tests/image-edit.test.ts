import { expect, test, vi } from 'vitest'
import {
  mkdtemp,
  readFile,
  mkdir,
  writeFile,
  symlink,
  rm,
} from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import type {
  ArticleComposeResult,
  ImageClient,
  ImageGenerateResult,
  StorageProvider,
} from '@metaontic/media-contracts'
import { ImageService } from '@metaontic/media-core'
import { createMediaApp } from '@metaontic/media-tools'
import { createConfig, MediaError } from '@metaontic/media-shared'
import { memoryStorage } from '../apps/dsh/src/adapters/storage-adapter'
import { storageAdapter } from '../apps/mcp/src/adapters/storage'
import { publicAddress } from '../packages/sdk/src/image/artifact'

const png = await readFile(
  'apps/workbuddy/experts/copywriter/assets/expert.png',
)
function mock() {
  return vi.fn<ImageClient['generate']>(async () => png)
}
async function app(
  storage: StorageProvider = memoryStorage(),
  generate = mock(),
) {
  const runtime = await createMediaApp({
    config: createConfig({}),
    storage,
    platform: { id: 'mcp', name: 'test', version: 'test' },
    logger: console,
    imageClient: { generate },
  })
  return {
    ...runtime,
    generate,
    async call<T>(name: string, input: unknown) {
      const result = await runtime.tools.execute(name, input)
      if (!result.success) throw Error(result.error.code)
      return result.data as T
    },
  }
}
test('牧羊老人连续改图、历史分支和隔离', async () => {
  const storage = memoryStorage(),
    generate = mock()
  const service = new ImageService({ generate }, storage)
  const first = (await service.generate({ prompt: '牧羊老人' })).images[0]
  let previous = first
  for (const [index, prompt] of [
    '衣服改深蓝',
    '去帽保留深蓝',
    '改为秋天戈壁，保留无帽深蓝',
    '只改比例',
  ].entries()) {
    const output = await service.edit({
      prompt,
      images: [{ assetId: previous.id }],
      ...(index === 3 ? { aspectRatio: '16:9' } : {}),
    })
    expect(output.images[0]).toMatchObject({
      rootId: first.id,
      parentId: previous.id,
      version: index + 2,
    })
    expect(
      Buffer.from(generate.mock.lastCall![0].references![0].data).equals(png),
    ).toBe(true)
    previous = output.images[0]
  }
  expect(generate.mock.lastCall?.[0].size).toBe('1424x800')
  const branch = (
    await service.edit({
      prompt: '从初版修改',
      images: [{ assetId: first.id }],
    })
  ).images[0]
  const result = await service.inspect({ assetId: first.id })
  expect(result.history).toHaveLength(6)
  expect(branch.parentId).toBe(first.id)
  expect(result.latestAssetId).toBe(branch.id)
  expect(new Set(result.history.map((x) => x.assetId)).size).toBe(6)
  expect(Buffer.from((await storage.read(first.path))!)).toEqual(png)
  await expect(
    new ImageService({ generate }, storage).inspect({ assetId: first.id }),
  ).rejects.toMatchObject({ code: 'IMAGE_INVALID' })
})
test('精确输出回读、补边与多图输入顺序', async () => {
  const storage = memoryStorage(),
    generate = mock(),
    service = new ImageService({ generate }, storage)
  const result = await service.generate({
    prompt: '图',
    size: '1440×1440',
    quality: 'high',
  })
  expect(generate.mock.calls[0][0].size).toBe('2048x2048')
  const photo = result.images[0]
  const bytes = Buffer.from((await storage.read(photo.path))!)
  expect([bytes.readUInt32BE(16), bytes.readUInt32BE(20)]).toEqual([1440, 1440])
  expect(result.original?.width).toBe(512)
  const edited = await service.edit({
    prompt: '图一人物，图二场景',
    images: [{ assetId: photo.id }, { assetId: result.original!.id }],
    size: '470x200',
  })
  expect(
    generate.mock.lastCall?.[0].references?.map((r) => r.data.length),
  ).toEqual([bytes.length, png.length])
  expect(edited.images[0]).toMatchObject({
    width: 470,
    height: 200,
    hasAlpha: true,
    ratio: '47:20',
  })
  expect(edited.images[0].path).not.toBe(photo.path)
})
test('本地授权导入、原图保护、伪造文件与路径限制', async () => {
  const root = await mkdtemp(join(tmpdir(), 'image-source-'))
  try {
    const folder = join(root, 'imports')
    await mkdir(folder)
    await writeFile(join(folder, '原图.png'), png)
    await writeFile(join(folder, 'bad.png'), png.subarray(0, 100))
    await symlink(join(folder, '原图.png'), join(folder, 'link.png'))
    const svc = new ImageService(undefined, storageAdapter(root))
    const { image } = await svc.inspect({ localPath: '原图.png' })
    expect(image).toMatchObject({
      format: 'png',
      mimeType: 'image/png',
      bytes: png.length,
      hasAlpha: true,
      width: 512,
      height: 512,
      version: 1,
    })
    expect(await readFile(image.path)).toEqual(png)
    expect(await readFile(join(folder, '原图.png'))).toEqual(png)
    for (const localPath of [
      'link.png',
      '../原图.png',
      '/etc/passwd',
      'bad.png',
      'https://localhost/a.png',
    ])
      await expect(svc.inspect({ localPath })).rejects.toBeInstanceOf(
        MediaError,
      )
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
test('只修改指定第二张图并另存文章，其他引用不变', async () => {
  const a = await app()
  const images = []
  for (const slot of ['one', 'two']) {
    const result = await a.call<ImageGenerateResult>('image_generate', {
      prompt: slot,
    })
    images.push({ alt: slot, slot, assetId: result.images[0].assetId })
  }
  const original = await a.call<ArticleComposeResult>('article_compose', {
    markdown: '第一段\n\n<!-- media:one -->\n\n第二段\n\n<!-- media:two -->',
    images,
  })
  const output = await a.call<ImageGenerateResult>('image_edit', {
    prompt: '改背景',
    images: [{ assetId: images[1].assetId }],
    replace: { articleId: original.articleId, slot: 'two' },
  })
  expect(output.article?.articleId).not.toBe(original.articleId)
  expect(output.article?.markdown).toBe(original.markdown)
  expect(output.article?.images.map((i) => i.assetId)).toEqual([
    images[0].assetId,
    output.images[0].assetId,
  ])
  expect(output.article?.images[1]).toMatchObject({versionId:output.images[0].versionId,position:2,sectionId:'two'})
 expect(output.article).toMatchObject({assetId:original.assetId,parentVersionId:original.versionId,version:2})
 expect(original.images[1].versionId).not.toBe(output.images[0].versionId)
 expect(a.generate).toHaveBeenCalledTimes(3)
  await a.dispose()
})
test('编辑失败、未知状态与并发重复保护', async () => {
  const a = await app()
  const first = await a.call<ImageGenerateResult>('image_generate', {
    prompt: '原图',
  })
  const input = { prompt: '改图', images: [{ assetId: first.images[0].id }] }
  a.generate.mockRejectedValueOnce(new MediaError('IMAGE_TIMEOUT'))
  const [one, two] = await Promise.all([
    a.tools.execute('image_edit', input),
    a.tools.execute('image_edit', input),
  ])
  expect(one).toMatchObject({ error: { code: 'IMAGE_TIMEOUT' } })
  expect(two).toMatchObject({ error: { code: 'IMAGE_BUSY' } })
  expect(await a.tools.execute('image_edit', input)).toMatchObject({
    error: { code: 'IMAGE_BUSY' },
  })
  for (const invalid of [
    { images: [{}] },
    { images: [] },
    { images: Array(5).fill(input.images[0]) },
    { mask: 'x' },
    { size: '5000x5' },
    { images: [{ url: 'http://localhost' }] },
  ]) {
    expect(
      await a.tools.execute('image_edit', { ...input, ...invalid }),
    ).toMatchObject({ success: false })
  }
  expect(a.generate).toHaveBeenCalledTimes(2)
  await a.dispose()
})
test('取件拒绝非公网地址', () => {
  for (const ip of [
    '127.0.0.1',
    '10.0.0.1',
    '169.254.169.254',
    '172.16.0.1',
    '192.168.0.1',
    '100.64.0.1',
    '::1',
    '0.0.0.0',
    '224.0.0.1',
  ])
    expect(publicAddress(ip)).toBe(false)
  expect(publicAddress('8.8.8.8')).toBe(true)
})

test('纯尺寸操作不联网，防止素材被替换后误上传', async () => {
  const generate = mock(),
    storage = memoryStorage(),
    service = new ImageService({ generate }, storage)
  const base = (await service.generate({ prompt: '底图' })).images[0]
  const result = await service.edit({
    prompt: '居中裁切',
    mode: 'resize',
    fit: 'cover',
    size: '1920x1080',
    images: [{ assetId: base.id }],
  })
  expect(result.images[0]).toMatchObject({
    width: 1920,
    height: 1080,
    ratio: '16:9',
    parentId: base.id,
  })
  const tampered = Buffer.from(png)
  tampered[50] ^= 1
  await storage.write(base.path, tampered)
  await expect(
    service.edit({ prompt: '改图', images: [{ assetId: base.id }] }),
  ).rejects.toMatchObject({ code: 'IMAGE_INVALID' })
  expect(generate).toHaveBeenCalledTimes(1)
})
test('宽画幅使用本地输出，不向模型提交未证实的尺寸', async () => {
  const generate = mock(),
    service = new ImageService({ generate }, memoryStorage())
  const result = await service.generate({
    prompt: '宽幅',
    aspectRatio: '2.35:1',
  })
  expect(generate.mock.calls[0][0].size).toBe('1424x800')
  expect(result.images[0]).toMatchObject({
    width: 2350,
    height: 1000,
    ratio: '47:20',
  })
})
