import { expect, test, vi } from 'vitest'
import {
  mcpResult,
  previewLimits,
  type ToolRegistry,
} from '@metaontic/media-tools'
import { memoryStorage } from '../apps/dsh/src/adapters/storage-adapter'
import { toolAdapter } from '../apps/dsh/src/adapters/tools'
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
