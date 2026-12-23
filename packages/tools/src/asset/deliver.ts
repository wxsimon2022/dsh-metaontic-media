import { z } from 'zod/v4'
import type { ToolDefinition } from '@metaontic/media-contracts'
import {
  getArticle,
  ImageService,
  prepareArticleDelivery,
} from '@metaontic/media-core'
import { MediaError } from '@metaontic/media-shared'

const schema = z.strictObject({
  kind: z.enum(['image', 'article']).describe('要交付的作品类型。'),
  assetId: z.string().uuid().describe('已保存作品的 assetId。'),
  versionId: z
    .string()
    .uuid()
    .describe('本次交付的明确版本 ID，不猜测当前版本。'),
})
export const mediaDeliverTool = {
  name: 'media_deliver',
  description:
    '免费准备已保存的指定图片或图文文章版本的真实交付文件，不调用模型、不修改版本、不接受磁盘路径。返回 delivery 状态；仍需宿主实际展示文件，不能把准备完成当作用户已看到。',
  inputSchema: schema,
  async execute(input, ctx) {
    const { kind, assetId, versionId } = schema.parse(input)
    const service = new ImageService(undefined, ctx.storage, ctx.assets)
    if (kind === 'image') {
      const { asset, data } = await service.readVersion(assetId, versionId)
      if (asset.assetId !== assetId || asset.versionId !== versionId)
        throw new MediaError('IMAGE_INVALID')
      const filename = 'image-v' + asset.version + '.' + asset.format
      const delivery = ctx.storage.stageDelivery
        ? await ctx.storage.stageDelivery(versionId, filename, data)
        : { mode: 'native' as const }
      return { assetId, versionId, kind, delivery, images: [asset] }
    }
    const article = await getArticle(ctx, versionId, versionId, true)
    if (article.assetId !== assetId || article.versionId !== versionId)
      throw new MediaError('INVALID_ARGUMENT')
    if (!ctx.storage.stageDelivery)
      return { ...article, kind, delivery: { mode: 'native' as const } }
    // 重新从固定插槽与原始素材渲染独立 HTML，不复制未经校验的任意磁盘文件。
    const preview = await prepareArticleDelivery(ctx, article)
    const delivery = await ctx.storage.stageDelivery(
      versionId,
      'article-preview.html',
      new TextEncoder().encode(preview.html),
    )
    return { ...article, kind, delivery, deliveryQuality: preview.quality }
  },
} satisfies ToolDefinition
