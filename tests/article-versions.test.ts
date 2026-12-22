import { test, expect, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import {
  ImageService,
  composeVersion,
  articleHistory,
  restoreArticle,
  getArticle,
  replaceArticleImage,
  createIllustration,
} from '@metaontic/media-core'
import type { ToolContext } from '@metaontic/media-contracts'
import { memoryStorage } from '../apps/dsh/src/adapters/storage-adapter'

const png = readFileSync('apps/workbuddy/experts/copywriter/assets/expert.png')
function setup() {
  const generate = vi.fn(async () => png)
  const storage = memoryStorage()
  const ctx = {
    storage,
    assets: new Map(),
    articles: new Map(),
    imageClient: { generate },
  } as unknown as ToolContext
  return { ctx, generate, storage }
}
const input = {
  markdown: '# 文章\n\n正文\n\n<!-- media:cover -->',
  images: [],
  failedSlots: ['cover'],
}
test('原图可在确认后本地补入；跨文章恢复被拒绝，恢复后能继续分支', async () => {
  const { ctx, generate } = setup()
  const first = await composeVersion(input, ctx)
  const other = await composeVersion(input, ctx)
  const pending = await createIllustration(
    {
      prompt: '民勤',
      aspectRatio: '3:4',
      replace: { articleId: first.articleId, slot: 'cover' },
    },
    ctx,
  )
  expect(pending.articleUpdate).toBe('needs_confirmation')
  const { assetId, versionId } = pending.images[0]
  const change = {
    articleId: first.articleId,
    slot: 'cover',
    assetId,
    versionId,
  }
  const second = await replaceArticleImage(ctx, change)
  expect(second.parentVersionId).toBe(first.articleId)
  expect(second.markdown).toContain('images/cover.png')
  await expect(
    restoreArticle(ctx, first.articleId, other.articleId),
  ).rejects.toThrow()
  expect((await getArticle(ctx, first.articleId)).articleId).toBe(
    second.articleId,
  )
  await restoreArticle(ctx, second.articleId, first.articleId)
  expect((await getArticle(ctx, second.articleId)).articleId).toBe(
    first.articleId,
  )
  const third = await replaceArticleImage(ctx, change)
  expect(third.version).toBe(3)
  expect(
    (await articleHistory(ctx, first.articleId)).versions.map((v) => v.version),
  ).toEqual([1, 2, 3])
  expect(generate).toHaveBeenCalledTimes(1)
})
test('目标尺寸写入失败仍交付可读取原图，不重复请求', async () => {
  const { ctx, storage, generate } = setup()
  const write = storage.write.bind(storage)
  let writes = 0
  storage.write = async (p, b) => {
    if (++writes === 2) throw Error('disk full')
    await write(p, b)
  }
  const service = new ImageService(ctx.imageClient, storage, ctx.assets)
  const result = await service.generate({
    prompt: '民勤',
    width: 256,
    height: 256,
  })
  expect(writes).toBe(2)
  expect(result.processingStatus).toBe('partial')
  expect(result.meetsRequirements).toBe(false)
  expect(result.warning).toContain('保存失败')
  const original = result.images[0]
  expect((await service.get(original.assetId, original.versionId)).width).toBe(
    512,
  )
  expect(generate).toHaveBeenCalledTimes(1)
})
