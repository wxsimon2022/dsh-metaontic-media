import { expect, test, vi } from 'vitest'
import {
  mcpResult,
  previewLimits,
  type ToolRegistry,
} from '@metaontic/media-tools'
import { memoryStorage } from '../apps/dsh/src/adapters/storage-adapter'
import { toolAdapter } from '../apps/dsh/src/adapters/tools'
import { toolAdapter as workbuddyAdapter } from '../apps/workbuddy/src/adapters/tools'
import { imageGenerateTool } from '@metaontic/media-tools'

const image = (id: string) => ({
  assetId: 'a' + id,
  versionId: id,
  mediaType: 'image',
  format: 'png',
  mimeType: 'image/png',
  width: 1,
  height: 1,
  createdAt: '2026',
  fileSize: 2,
  path: '/private/' + id,
  localPath: '/private/' + id,
  debug: 'unsafe',
})
test('双端逐张预览、读取失败与容量边界不改变版本和素材数量', async () => {
  const store = memoryStorage()
  const images = [
    image('1'),
    image('2'),
    image('3'),
    { ...image('4'), fileSize: previewLimits.bytes + 1 },
    image('5'),
  ]
  for (const i of images.slice(1))
    await store.write(i.path, Uint8Array.of(1, 2))
  const read = vi.spyOn(store, 'read')
  const data = {
    images,
    original: images[0],
    article: {
      images: [{ path: '/private/secret', headers: { token: 'secret' } }],
    },
    warning: '保留原始提示',
  }
  const result = { success: true as const, data }
  const mcp = await mcpResult(result, store)
  expect(read).toHaveBeenCalledTimes(4)
  expect(mcp.content.map((i) => i.type)).toEqual(['text', 'image', 'image'])
  expect(mcp.structuredContent).toMatchObject({
    data: { warning: expect.stringMatching(/保留原始提示.*第1张.*限制/) },
  })
  const registry = {
    list: () => [imageGenerateTool],
    execute: async () => result,
  } as unknown as ToolRegistry
  const tool = toolAdapter(registry, store, {
    saveImage: async ({ name }) => ({ attachmentId: name }),
  }).list()[0]
  const value = await tool.execute({})
  expect(tool.output.render({}, value)).toHaveLength(3)
  const sanitized = JSON.stringify([mcp, value])
  expect(sanitized).not.toMatch(/private|unsafe|secret/)
  expect(value).toMatchObject(mcp.structuredContent)
  expect(
    JSON.parse(mcp.content[0].text).data.images.map(
      (i: { versionId: string }) => i.versionId,
    ),
  ).toEqual(['1', '2', '3', '4', '5'])
  const failed = toolAdapter(registry, store, {
    saveImage: async () => {
      throw Error('secret')
    },
  }).list()[0]
  expect(await failed.execute({})).toMatchObject({
    success: true,
    data: { warning: expect.stringContaining('第2张') },
  })
})

test('超过旧 8MiB 预览上限的大图生成轻量附件，不覆盖原始成品', async () => {
  const { createRequire } = await import('node:module')
  const { randomBytes } = await import('node:crypto')
  const require = createRequire(
    new URL('../packages/core/package.json', import.meta.url),
  )
  const { encode } = require('fast-png') as {
    encode: (image: {
      width: number
      height: number
      channels: number
      data: Uint8Array
    }) => Uint8Array
  }
  const width = 1600,
    height = 1600
  const bytes = encode({
    width,
    height,
    channels: 4,
    data: randomBytes(width * height * 4),
  })
  expect(bytes.length).toBeGreaterThan(previewLimits.bytes)
  const store = memoryStorage()
  const large = {
    ...image('large'),
    width,
    height,
    fileSize: bytes.length,
    bytes: bytes.length,
  }
  await store.write(large.path, bytes)
  const result = { success: true as const, data: { images: [large] } }
  const mcp = await mcpResult(result, store)
  expect(mcp.content).toHaveLength(2)
  const preview = mcp.content[1]
  expect(preview.type).toBe('image')
  if (preview.type !== 'image') throw Error('缺少图片内容块')
  const display = Buffer.from(preview.data, 'base64')
  expect(display.length).toBeLessThanOrEqual(previewLimits.imageBytes)
  expect(
    Math.max(display.readUInt32BE(16), display.readUInt32BE(20)),
  ).toBeLessThanOrEqual(768)
  expect(mcp.structuredContent).toMatchObject({
    data: {
      images: [{ width, height, fileSize: bytes.length }],
      warning: expect.stringContaining('轻量预览'),
    },
  })
  expect(
    Buffer.compare(
      Buffer.from((await store.read(large.path))!),
      Buffer.from(bytes),
    ),
  ).toBe(0)
}, 20000)

test('整篇文章按正文顺序返回真实图片，失败插槽不会导致图片错位，双端一致', async () => {
  const store = memoryStorage()
  const articleId = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee'
  const make = (slot: string, relativePath: string, versionId: string) => ({
    slot,
    relativePath,
    versionId,
    alt: slot,
    assetId: versionId,
    path: 'articles/' + articleId + '/images/' + relativePath,
    fileSize: 2,
    mimeType: 'image/png',
    width: 1,
    height: 1,
  })
  const images = [
    make('cover', 'cover.png', 'v-cover'),
    make('one', 'illustration-01.png', 'v-one'),
    make('two', 'illustration-02.png', 'v-two'),
  ]
  await store.write(images[0]!.path, Uint8Array.of(1, 2))
  await store.write(images[2]!.path, Uint8Array.of(3, 4))
  const data = {
    articleId,
    markdown:
      '# 标题\n\n![封面](images/cover.png)\n\n第一段\n\n![一](images/illustration-01.png)\n\n第二段\n\n![二](images/illustration-02.png)\n\n结尾',
    standaloneHtmlPath: 'articles/' + articleId + '/article-preview.html',
    images,
  }
  const result = { success: true as const, data }
  const mcp = await mcpResult(result, store)
  expect(
    mcp.content
      .slice(1)
      .map((block) => (block.type === 'text' ? block.text : block.data)),
  ).toEqual([
    '# 标题',
    'AQI=',
    '第一段',
    '图片：one（请在完整图文文件中查看）',
    '第二段',
    'AwQ=',
    '结尾',
  ])
  expect(mcp.structuredContent.success).toBe(true)
  if (!mcp.structuredContent.success) throw Error('文章展示失败')
  expect(mcp.structuredContent.data).toMatchObject({
    articlePreviewSlots: ['cover', 'two'],
    standaloneHtmlPath: data.standaloneHtmlPath,
  })
  const registry = {
    list: () => [imageGenerateTool],
    execute: async () => result,
  } as unknown as ToolRegistry
  const tool = toolAdapter(registry, store, {
    saveImage: async ({ name }) => ({ attachmentId: name }),
  }).list()[0]!
  const value = await tool.execute({})
  expect(
    tool.output
      .render({}, value)
      .slice(1)
      .map((block) => (block.type === 'text' ? block.text : block.attachment)),
  ).toEqual([
    '# 标题',
    { attachmentId: 'v-cover' },
    '第一段',
    '图片：one（请在完整图文文件中查看）',
    '第二段',
    { attachmentId: 'v-two' },
    '结尾',
  ])
  expect(JSON.stringify(mcp.structuredContent)).not.toContain('data:image')
})

test('真实 PNG 在 MCP 与 WorkBuddy 适配器中保留有效图片内容块，DSH 附件不回归', async () => {
  const { readFileSync } = await import('node:fs')
  const png = readFileSync(
    'apps/workbuddy/experts/copywriter/assets/expert.png',
  )
  const store = memoryStorage()
  const real = {
    ...image('real'),
    width: 512,
    height: 512,
    fileSize: png.length,
    bytes: png.length,
    path: 'images/real.png',
    localPath: 'images/real.png',
  }
  await store.write(real.path, png)
  const result = { success: true as const, data: { images: [real] } }
  const mcp = await mcpResult(result, store)
  expect(mcp.content.map((item) => item.type)).toEqual(['text', 'image'])
  const block = mcp.content[1]
  if (block.type !== 'image') throw Error('缺少图片内容块')
  expect(block.mimeType).toBe('image/png')
  const decoded = Buffer.from(block.data, 'base64')
  expect(decoded.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a')
  expect(decoded.equals(png)).toBe(true)
  expect(decoded.readUInt32BE(16)).toBe(512)
  expect(decoded.readUInt32BE(20)).toBe(512)
  expect(JSON.stringify(mcp.structuredContent)).not.toContain('data:image')

  const registry = {
    list: () => [imageGenerateTool],
    execute: async () => result,
  } as unknown as ToolRegistry
  const workbuddy = workbuddyAdapter(registry, store)
  const reply = await workbuddy.call('image_generate', {})
  expect(reply.content.map((item) => item.type)).toEqual(['text', 'image'])
  const adapterBlock = reply.content[1]
  if (adapterBlock.type !== 'image')
    throw Error('WorkBuddy 适配器丢失图片内容块')
  expect(adapterBlock.mimeType).toBe('image/png')
  expect(Buffer.from(adapterBlock.data, 'base64').equals(png)).toBe(true)

  const dsh = toolAdapter(registry, store, {
    saveImage: async ({ name, data }) => {
      expect(Buffer.from(data).equals(png)).toBe(true)
      return { attachmentId: name }
    },
  }).list()[0]!
  const value = await dsh.execute({})
  expect(dsh.output.render({}, value).map((item) => item.type)).toEqual([
    'text',
    'image',
  ])
})
