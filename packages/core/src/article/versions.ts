import type {
  ArticleComposeInput,
  ComposedArticleImage,
  ArticleComposeResult,
  ImageGenerateInput,
  ImageEditInput,
  AssetVersion,
  ToolContext,
} from '@metaontic/media-contracts'
import { MediaError } from '@metaontic/media-shared'
import { ImageService } from '../image/index.js'
import { AssetRepository } from '../asset/repository.js'
import {
  articleMarkdown,
  composeArticle,
  standaloneArticle,
} from './article-composer.js'

interface Template extends ArticleComposeInput {
  assetId: string
  versionId: string
  version: number
  memoryEntry?: ArticleVersion
}
type ArticleVersion = AssetVersion & {
  title?: string
  filePath: string
  images: ComposedArticleImage[]
  standaloneHtmlQuality?: ArticleComposeResult['standaloneHtmlQuality']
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
    input.images.map(async (i, imageIndex) => {
      try {
        return await service.get(i.assetId, i.versionId)
      } catch (error) {
        if (
          error instanceof MediaError &&
          (error.code === 'IMAGE_INVALID' || error.code === 'INVALID_ARGUMENT')
        )
          throw new MediaError(error.code, error, { imageIndex })
        throw error
      }
    }),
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
    title: input.markdown
      .split('\n')
      .find((line) => line.trim())
      ?.replace(/^#+\s*/, '')
      .trim()
      .slice(0, 100),
    filePath: result.articlePath,
    createdAt: new Date().toISOString(),
    images: result.images,
    standaloneHtmlQuality: result.standaloneHtmlQuality,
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
            ...(result.standaloneHtmlPath ? [result.standaloneHtmlPath] : []),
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
  ctx.articles.set(
    versionId,
    store ? template : Object.assign(template, { memoryEntry: entry }),
  )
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
      result.article = await replaceArticleImage(ctx, {
        ...replace,
        assetId: result.images[0].assetId,
        versionId: result.images[0].versionId,
      })
      result.articleUpdate = 'updated'
    } catch {
      result.articleUpdate = 'failed'
      result.warning = [
        result.warning,
        '图片已保存，文章更新失败。请使用 article_image_replace 复用新素材，不要重复生图。',
      ]
        .filter(Boolean)
        .join(' ')
    }
  }
  return result
}

interface Replacement {
  articleId: string
  slot: string
  assetId: string
  versionId: string
  alt?: string
}

// 以明确的文章版本为父节点，固定图片版本，不触发模型请求。
export async function replaceArticleImage(
  ctx: ToolContext,
  input: Replacement,
) {
  const parent = await articleTemplate(ctx, input.articleId)
  if (!parent) throw new MediaError('INVALID_ARGUMENT')
  const { slot, assetId, versionId } = input
  const prior = parent.images.find((i) => i.slot === slot)
  if (!prior && !parent.failedSlots?.includes(slot))
    throw new MediaError('INVALID_ARGUMENT')
  const next = {
    slot,
    assetId,
    versionId,
    alt: input.alt ?? prior?.alt ?? slot,
  }
  return composeVersion(
    {
      markdown: parent.markdown,
      failedSlots: parent.failedSlots?.filter((s) => s !== slot),
      images: prior
        ? parent.images.map((i) => (i === prior ? next : i))
        : [...parent.images, next],
    },
    ctx,
    parent,
  )
}

async function articleState(ctx: ToolContext, articleId: string) {
  const anchor = await articleTemplate(ctx, articleId)
  if (!anchor) throw new MediaError('INVALID_ARGUMENT')
  const { assetId } = anchor
  if (ctx.storage.manifests) {
    const repo = new AssetRepository<ArticleVersion>(
      ctx.storage.manifests,
      'article',
    )
    const { currentVersionId, versions } = await repo.get(assetId)
    return { assetId, currentVersionId, versions }
  }
  // 仅内存宿主按最近选中的顺序维护指针；展示历史仍按版本序号排列。
  const versions: ArticleVersion[] = []
  for (const value of ctx.articles.values()) {
    const entry = (value as Template).memoryEntry
    if (entry?.assetId === assetId) versions.push(entry)
  }
  const currentVersionId = versions.at(-1)?.versionId
  if (!currentVersionId) throw new MediaError('INVALID_ARGUMENT')
  return {
    assetId,
    currentVersionId,
    versions: versions.sort((a, b) => a.version - b.version),
  }
}

export async function articleHistory(ctx: ToolContext, articleId: string) {
  const { assetId, currentVersionId, versions } = await articleState(
    ctx,
    articleId,
  )
  return {
    assetId,
    currentVersionId,
    versions: versions.map(
      ({ versionId, version, parentVersionId, createdAt, operation }) => ({
        versionId,
        version,
        parentVersionId,
        createdAt,
        operation,
      }),
    ),
  }
}

export async function getArticle(
  ctx: ToolContext,
  articleId: string,
  versionId?: string,
  bounded = false,
) {
  const state = await articleState(ctx, articleId)
  const entry = state.versions.find(
    (v) => v.versionId === (versionId ?? state.currentVersionId),
  )
  if (!entry) throw new MediaError('INVALID_ARGUMENT')
  const id = entry.versionId
  const template = await articleTemplate(ctx, id)
  if (!template || template.assetId !== state.assetId)
    throw new MediaError('INVALID_ARGUMENT')
  const articlePath = 'articles/' + id + '/article.md'
  const htmlPath = 'articles/' + id + '/article.html'
  const bytes =
    bounded && ctx.storage.readPreview
      ? await ctx.storage.readPreview(articlePath, 1024 * 1024)
      : await ctx.storage.read(articlePath)
  if (!bytes || !(await ctx.storage.exists(htmlPath)))
    throw new MediaError('IMAGE_INVALID')
  for (const item of entry.images) {
    const path = (item as { path?: string }).path
    if (
      !path ||
      !path.startsWith('articles/' + id + '/images/') ||
      !(await ctx.storage.exists(path))
    )
      throw new MediaError('IMAGE_INVALID')
  }
  const standaloneHtmlPath = 'articles/' + id + '/article-preview.html'
  const standalone: Pick<
    ArticleComposeResult,
    'standaloneHtmlPath' | 'standaloneHtmlQuality' | 'warning'
  > =
    (await ctx.storage.exists(standaloneHtmlPath)) &&
    entry.standaloneHtmlQuality
      ? {
          standaloneHtmlPath,
          standaloneHtmlQuality: entry.standaloneHtmlQuality,
          ...(entry.standaloneHtmlQuality === 'lightweight'
            ? { warning: '独立 HTML 使用部分轻量图片，完整原图仍在文章目录。' }
            : {}),
        }
      : {}
  return {
    ...standalone,
    images: entry.images,
    articleId: id,
    assetId: state.assetId,
    versionId: id,
    version: entry.version,
    parentVersionId: entry.parentVersionId,
    markdown: new TextDecoder().decode(bytes),
    articlePath,
    htmlPath,
    slots: template.images,
    failedSlots: template.failedSlots ?? [],
  }
}

export async function restoreArticle(
  ctx: ToolContext,
  articleId: string,
  versionId: string,
) {
  const result = await getArticle(ctx, articleId, versionId)
  if (ctx.storage.manifests) {
    await new AssetRepository<ArticleVersion>(
      ctx.storage.manifests,
      'article',
    ).update(result.assetId, versionId)
  } else {
    const selected = ctx.articles.get(versionId)!
    ctx.articles.delete(versionId)
    ctx.articles.set(versionId, selected)
  }
  return result
}

// 重新使用已绑定的版本渲染，避免将被替换的 HTML 或图片作为交付文件。
export async function prepareArticleDelivery(
  ctx: ToolContext,
  article: Awaited<ReturnType<typeof getArticle>>,
) {
  const service = new ImageService(undefined, ctx.storage, ctx.assets)
  const template = await articleTemplate(ctx, article.versionId)
  if (
    !template ||
    article.markdown !==
      articleMarkdown(
        template.markdown.replace(/\r\n/g, '\n'),
        article.images,
        template.failedSlots ?? [],
      )
  )
    throw new MediaError('IMAGE_INVALID')
  return standaloneArticle(article.markdown, article.images, {
    async read(path) {
      const image = article.images.find((item) => item.path === path)
      const slot = article.slots.find((item) => item.slot === image?.slot)
      if (
        !image ||
        !slot?.versionId ||
        image.versionId !== slot.versionId ||
        image.assetId !== slot.assetId
      )
        throw new MediaError('IMAGE_INVALID')
      const { asset, data } = await service.readVersion(
        slot.assetId,
        slot.versionId,
      )
      if (
        asset.assetId !== slot.assetId ||
        asset.versionId !== slot.versionId ||
        asset.mimeType !== image.mimeType
      )
        throw new MediaError('IMAGE_INVALID')
      return data
    },
  })
}
