import type {
  ArticleComposeInput,
  ImageGenerateInput,
  ImageEditInput,
  AssetVersion,
  ToolContext,
} from '@metaontic/media-contracts'
import { MediaError } from '@metaontic/media-shared'
import { ImageService } from '../image/index.js'
import { AssetRepository } from '../asset/repository.js'
import { composeArticle } from './article-composer.js'

interface Template extends ArticleComposeInput {
  assetId: string
  versionId: string
  version: number
}
type ArticleVersion = AssetVersion & {
  filePath: string
  images: ArticleComposeInput['images']
}
export async function articleTemplate(ctx: ToolContext, id: string) {
  const cached = ctx.articles.get(id) as Template | undefined
  if (cached) return cached
  const store = ctx.storage.manifests
  if (!store) return
  const raw = await store.read(id, 1)
  if (!raw) return
  const template: Template = JSON.parse(raw)
  if (template.versionId !== id || !template.assetId) return
  const manifest = await new AssetRepository<ArticleVersion>(
    store,
    'article',
  ).get(template.assetId)
  const entry = manifest.versions.find((v) => v.versionId === id)
  if (entry) return { ...template, version: entry.version }
}
export async function composeVersion(
  input: ArticleComposeInput,
  ctx: ToolContext,
  parent?: Template,
) {
  const service = new ImageService(undefined, ctx.storage, ctx.assets)
  const sources = await Promise.all(
    input.images.map((i) => service.get(i.assetId, i.versionId)),
  )
  const images = input.images.map((i, index) => ({
    ...i,
    assetId: sources[index].assetId,
    versionId: sources[index].versionId,
  }))
  const pinned = {
    markdown: input.markdown,
    images,
    failedSlots: input.failedSlots,
  }
  const result = await composeArticle(pinned, ctx.storage, (id, version) =>
    sources.find((v) => v.assetId === id && v.versionId === version),
  )
  const assetId = parent?.assetId ?? crypto.randomUUID()
  const versionId = result.articleId
  const entry: ArticleVersion = {
    assetId,
    versionId,
    parentVersionId: parent?.versionId ?? null,
    version: 1,
    operation: parent ? 'replace' : 'compose',
    filePath: result.articlePath,
    createdAt: new Date().toISOString(),
    images: result.images,
  }
  const template = { ...pinned, assetId, versionId, version: 1 }
  const store = ctx.storage.manifests
  if (store) {
    const repo = new AssetRepository<ArticleVersion>(store, 'article')
    let indexing = false
    try {
      if (!(await store.commit(versionId, 1, JSON.stringify(template))))
        throw new MediaError('IMAGE_SAVE_FAILED')
      indexing = true
      await repo.update(assetId, versionId, entry)
    } catch {
      // 日志可能已落盘但写入确认失败。仅在确认没有索引引用时清理本次生成的文件。
      const committed = indexing
        ? await repo.hasVersion(assetId, versionId).catch(() => undefined)
        : false
      if (committed === false) {
        await Promise.allSettled(
          [
            result.articlePath,
            result.htmlPath,
            ...result.images.map((i) => i.path),
          ].map(async (path) => ctx.storage.remove(path)),
        )
      }
      if (!committed) throw new MediaError('IMAGE_SAVE_FAILED')
    }
  } else
    entry.version =
      1 +
      [...ctx.articles.values()].filter(
        (t) => (t as Template).assetId === assetId,
      ).length
  template.version = entry.version
  ctx.articles.set(versionId, template)
  return {
    ...result,
    assetId,
    versionId,
    version: entry.version,
    parentVersionId: entry.parentVersionId,
  }
}

export async function createIllustration(
  input: ImageGenerateInput | ImageEditInput,
  ctx: ToolContext,
) {
  const { replace } = input
  const template = replace
    ? await articleTemplate(ctx, replace.articleId)
    : undefined
  const slot = template?.images.find((item) => item.slot === replace?.slot)
  const retry = replace && template?.failedSlots?.includes(replace.slot)
  if (replace && !slot && !retry) throw new MediaError('INVALID_ARGUMENT')
  const service = new ImageService(
    ctx.imageClient,
    ctx.storage,
    ctx.assets,
    ctx.preferences,
  )
  const result =
    'images' in input
      ? await service.edit(input)
      : await service.generate(input)
  if (replace && template && (slot || retry)) {
    if (result.meetsRequirements === false) {
      result.articleUpdate = 'needs_confirmation'
      result.warning = [
        result.warning,
        '原文未修改，请确认是否采用已保存的原图。不要重复生图。',
      ]
        .filter(Boolean)
        .join(' ')
      return result
    }
    try {
      result.article = await composeVersion(
        {
          ...template,
          failedSlots: template.failedSlots?.filter((s) => s !== replace.slot),
          images: slot
            ? template.images.map((item) =>
                item === slot
                  ? {
                      ...item,
                      assetId: result.images[0].assetId,
                      versionId: result.images[0].versionId,
                      alt: replace.alt ?? item.alt,
                    }
                  : item,
              )
            : [
                ...template.images,
                {
                  slot: replace.slot,
                  alt: replace.alt ?? replace.slot,
                  assetId: result.images[0].assetId,
                  versionId: result.images[0].versionId,
                },
              ],
        },
        ctx,
        template,
      )
      result.articleUpdate = 'updated'
    } catch {
      result.articleUpdate = 'failed'
      result.warning = [
        result.warning,
        '图片已保存，文章更新失败。请用新素材重新组装文章，不要重复生图。',
      ]
        .filter(Boolean)
        .join(' ')
    }
  }
  return result
}
