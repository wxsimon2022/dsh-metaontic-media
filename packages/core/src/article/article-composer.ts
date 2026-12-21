import type {
  ArticleComposeInput,
  ArticleComposeResult,
  GeneratedImage,
  StorageProvider,
} from '@metaontic/media-contracts'
import { MediaError } from '@metaontic/media-shared'
import { imageMetadata } from '../image/metadata.js'
import { renderArticleHtml } from './html-renderer.js'
import { validateArticleMarkers } from './article-validator.js'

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
    throw new MediaError('INVALID_ARGUMENT')
  const markers = validateArticleMarkers(input.markdown, [
    ...slots,
    ...failedSlots,
  ])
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
              position: [...markers.keys()].indexOf(request.slot) + 1,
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
    const markdown = input.markdown.replace(
      /^<!--\s*media:([a-z0-9][a-z0-9-]{0,63})\s*-->$/gm,
      (_token, slot: string) => {
        const image = saved.find((item) => item.slot === slot)
        if (!image) {
          if (failedSlots.includes(slot)) return ''
          throw new MediaError('INVALID_ARGUMENT')
        }
        const alt = image.alt.replace(/[\\\[\]\n\r]/g, ' ')
        return `![${alt}](images/${image.relativePath})`
      },
    )
    const finalMarkdown = markdown.replace(/\n{3,}/g, '\n\n').trim() + '\n'
    const articlePath = `articles/${articleId}/article.md`
    const htmlPath = `articles/${articleId}/article.html`
    await storage.write(articlePath, new TextEncoder().encode(finalMarkdown))
    createdPaths.push(articlePath)
    await storage.write(
      htmlPath,
      new TextEncoder().encode(renderArticleHtml(finalMarkdown)),
    )
    createdPaths.push(htmlPath)
    return {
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
