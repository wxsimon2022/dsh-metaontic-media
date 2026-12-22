import { test, expect, vi } from 'vitest'
import {
  composeVersion,
  createIllustration,
} from '../packages/core/src/article/versions.ts'
import { ImageService } from '../packages/core/src/image/index.ts'
import { composeArticle } from '../packages/core/src/article/article-composer.ts'
vi.mock('../packages/core/src/image/index.ts', () => ({
  ImageService: class {
    generate() {
      return ImageService.result
    }
    get() {
      return { assetId: 'img', versionId: 'image1' }
    }
  },
}))
vi.mock('../packages/core/src/article/article-composer.ts', () => ({
  composeArticle: vi.fn(async () => ({
    articleId: 'new',
    articlePath: 'new/md',
    htmlPath: 'new/html',
    images: [{ path: 'new/copy' }],
  })),
}))
function context() {
  const template = {
    assetId: 'article',
    versionId: 'old',
    markdown: '文',
    images: [{ slot: 'cover', assetId: 'prev' }],
  }
  return {
    articles: new Map([['old', template]]),
    storage: { remove: vi.fn() },
  }
}
test.each([true, false])(
  '配图根据要求达标状态判断，保留提示 %s',
  async (meetsRequirements) => {
    ImageService.result = {
      images: [{ assetId: 'img', versionId: 'image1' }],
      warning: '提示',
      meetsRequirements,
    }
    const ctx = context()
    const result = await createIllustration(
      { replace: { articleId: 'old', slot: 'cover' } },
      ctx,
    )
    expect(result.articleUpdate).toBe(
      meetsRequirements ? 'updated' : 'needs_confirmation',
    )
    expect(result.warning).toContain('提示')
    expect(ctx.articles.has('new')).toBe(meetsRequirements)
    expect(ctx.articles.get('old').images[0].assetId).toBe('prev')
  },
)
test.each(['template', 'index', 'lostAck', 'unknown'])(
  '文章提交故障 %s',
  async (failure) => {
    const ctx = context()
    const records = new Map()
    let attempted = false
    ctx.storage.manifests = {
      async read(id, revision) {
        if (attempted && failure === 'unknown') throw Error()
        return records.get(id + ':' + revision)
      },
      async commit(id, revision, data) {
        if (id === 'new') return failure !== 'template'
        attempted = true
        if (failure === 'lostAck') records.set(id + ':' + revision, data)
        throw Error()
      },
    }
    const action = composeVersion({ markdown: '文', images: [] }, ctx)
    if (failure === 'lostAck')
      await expect(action).resolves.toMatchObject({ versionId: 'new' })
    else await expect(action).rejects.toThrow()
    expect(composeArticle).toHaveBeenCalled()
    expect(ctx.storage.remove.mock.calls.flat()).toEqual(
      ['template', 'index'].includes(failure)
        ? ['new/md', 'new/html', 'new/copy']
        : [],
    )
    expect(ctx.articles.has('new')).toBe(failure === 'lostAck')
  },
)
