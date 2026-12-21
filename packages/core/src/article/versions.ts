import type {
  ArticleComposeInput,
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
  if (manifest.versions.some((v) => v.versionId === id)) return template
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
    if (!(await store.commit(versionId, 1, JSON.stringify(template))))
      throw new MediaError('IMAGE_SAVE_FAILED')
    await new AssetRepository<ArticleVersion>(store, 'article').update(
      assetId,
      versionId,
      entry,
    )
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
