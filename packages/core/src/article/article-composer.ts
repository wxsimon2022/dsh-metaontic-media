import type {
  ArticleComposeInput,
  ArticleComposeResult,
  GeneratedImage,
  StorageProvider,
} from '@metaontic/media-contracts'
import { MediaError } from '@metaontic/media-shared'
import { imageMetadata } from '../image/metadata.js'
import { renderArticleHtml } from './html-renderer.js'
import { imagePreview } from '../image/resize.js'
import {
  removeFailedMarkers,
  validateArticleMarkers,
} from './article-validator.js'

// 原图合计不超过预算时内嵌原始字节，否则生成独立阅读预览，保留原图。
const standaloneBudget = 32 * 1024 * 1024
export async function standaloneArticle(
  markdown: string,
  images: ArticleComposeResult['images'],
  storage: Pick<StorageProvider, 'read'>,
) {
  const total = images.reduce((sum, image) => sum + (image.fileSize ?? 0), 0)
  const limit =
    total > standaloneBudget
      ? Math.floor(standaloneBudget / Math.max(1, images.length))
      : standaloneBudget
  const embedded = new Map<string, string>()
  let lightweight = false
  let remaining = standaloneBudget
  for (const image of images) {
    const bytes = await storage.read(image.path)
    if (!bytes || bytes.length !== image.fileSize)
      throw new MediaError('IMAGE_INVALID')
    const display = await imagePreview(bytes, Math.min(limit, remaining))
    remaining -= display.bytes.length
    lightweight ||= display.bytes !== bytes
    embedded.set(
      'images/' + image.relativePath,
      'data:' +
        display.mimeType +
        ';base64,' +
        Buffer.from(display.bytes).toString('base64'),
    )
  }
  return {
    html: renderArticleHtml(markdown, embedded),
    quality: lightweight ? ('lightweight' as const) : ('original' as const),
  }
}

export async function composeArticle(
  input: ArticleComposeInput,
  storage: StorageProvider,
  resolveImage: (
    assetId: string,
    versionId?: string,
  ) => GeneratedImage | undefined,
): Promise<ArticleComposeResult> {
  const slots = input.images.map((image) => image.slot)
  const failedSlots = input.failedSlots ?? []
  if (
    new Set(slots).size !== slots.length ||
    new Set(
      input.images.map(
        (image) => image.assetId + '@' + (image.versionId ?? ''),
      ),
    ).size !== input.images.length ||
    new Set(failedSlots).size !== failedSlots.length ||
    failedSlots.some((slot) => slots.includes(slot))
  )
    throw new MediaError('INVALID_ARGUMENT', undefined, { slotConflict: true })
  const draft = input.markdown.replace(/\r\n/g, '\n')
  // 保留失败插槽的原始序号，补图时其他图片不移位。
  const markers = new Map<string, number>()
  validateArticleMarkers(
    removeFailedMarkers(draft, failedSlots, markers),
    slots,
  )
  const articleId = crypto.randomUUID()
  const saved: ArticleComposeResult['images'] = []
  const createdPaths: string[] = []
  try {
    for (const request of [...input.images].sort(
      (a, b) => markers.get(a.slot)! - markers.get(b.slot)!,
    )) {
      const source = resolveImage(request.assetId, request.versionId)
      if (!source || !(await storage.exists(source.path)))
        throw new MediaError('IMAGE_INVALID')
      const bytes = await storage.read(source.path)
      if (!bytes) throw new MediaError('IMAGE_INVALID')
      const actual = imageMetadata(bytes)
      if (
        actual.mimeType !== source.mimeType ||
        actual.width !== source.width ||
        actual.height !== source.height
      )
        throw new MediaError('IMAGE_INVALID')
      const purpose = request.slot === 'cover' ? 'cover' : 'illustration'
      const extension = actual.extension
      const filename =
        purpose === 'cover'
          ? 'cover.' + extension
          : `illustration-${String(saved.filter((item) => item.purpose === 'illustration').length + 1).padStart(2, '0')}.${extension}`
      const relativePath = filename
      const articleImagePath = `articles/${articleId}/images/${filename}`
      await storage.write(articleImagePath, bytes)
      createdPaths.push(articleImagePath)
      saved.push({
        slot: request.slot,
        ...(request.versionId
          ? {
              versionId: request.versionId,
              sectionId: request.slot,
              position: markers.get(request.slot)!,
            }
          : {}),
        assetId: source.assetId,
        purpose,
        alt: request.alt.trim(),
        relativePath,
        path: articleImagePath,
        fileSize: bytes.length,
        mimeType: actual.mimeType,
        width: actual.width,
        height: actual.height,
      })
    }
    const finalMarkdown = articleMarkdown(draft, saved, failedSlots)
    const articlePath = `articles/${articleId}/article.md`
    const htmlPath = `articles/${articleId}/article.html`
    await storage.write(articlePath, new TextEncoder().encode(finalMarkdown))
    createdPaths.push(articlePath)
    await storage.write(
      htmlPath,
      new TextEncoder().encode(renderArticleHtml(finalMarkdown)),
    )
    createdPaths.push(htmlPath)
    // 独立文件失败不丢失已排版的 Markdown、HTML 和原始图片。
    let standalone: Pick<
      ArticleComposeResult,
      'standaloneHtmlPath' | 'standaloneHtmlQuality' | 'warning'
    > = {}
    try {
      const preview = await standaloneArticle(finalMarkdown, saved, storage)
      const standaloneHtmlPath = `articles/${articleId}/article-preview.html`
      await storage.write(
        standaloneHtmlPath,
        new TextEncoder().encode(preview.html),
      )
      createdPaths.push(standaloneHtmlPath)
      standalone = {
        standaloneHtmlPath,
        standaloneHtmlQuality: preview.quality,
        ...(preview.quality === 'lightweight'
          ? { warning: '独立 HTML 使用部分轻量图片，完整原图仍在文章目录。' }
          : {}),
      }
    } catch {
      standalone = {
        warning:
          '独立 HTML 无法生成，请保留 article.html 与其 images 目录整体打开；不要重新生图。',
      }
    }
    return {
      ...standalone,
      articleId,
      markdown: finalMarkdown,
      articlePath,
      htmlPath,
      images: saved,
      failedSlots: [...failedSlots],
    }
  } catch (error) {
    const cleanup = await Promise.allSettled(
      createdPaths.map((path) => storage.remove(path)),
    )
    if (cleanup.some((result) => result.status === 'rejected'))
      throw new MediaError('IMAGE_SAVE_FAILED')
    throw error
  }
}

export function articleMarkdown(
  draft: string,
  saved: ArticleComposeResult['images'],
  failedSlots: string[],
) {
  const markdown = removeFailedMarkers(draft, failedSlots).replace(
    /^<!--\s*media:([a-z0-9][a-z0-9-]{0,63})\s*-->$/gm,
    (_token, slot: string) => {
      const image = saved.find((item) => item.slot === slot)
      if (!image) {
        throw new MediaError('INVALID_ARGUMENT')
      }
      const alt = image.alt.replace(/[\\\[\]\n\r]/g, ' ')
      return `![${alt}](images/${image.relativePath})`
    },
  )
  return markdown.replace(/\n{3,}/g, '\n\n').trim() + '\n'
}
