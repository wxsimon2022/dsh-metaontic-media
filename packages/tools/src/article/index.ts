import type {
  ArticleComposeInput,
  ArticleComposeResult,
  ToolDefinition,
} from '@metaontic/media-contracts'
import { composeArticle } from '@metaontic/media-core'
import { MediaError } from '@metaontic/media-shared'
import { z } from 'zod/v4'

export const articleComposeSchema = z.strictObject({
  markdown: z.string().trim().min(1).max(100_000),
  images: z
    .array(
      z.strictObject({
        slot: z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/),
        assetId: z.string().uuid(),
        alt: z.string().trim().min(1).max(240),
      }),
    )
    .max(10),
  failedSlots: z
    .array(z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/))
    .max(10)
    .optional(),
})

export const articleComposeTool = Object.freeze({
  name: 'article_compose',
  description:
    '将文章中的 <!-- media:slot --> 标记与本次运行时已生成的图片 assetId 确定性组装为可移动的 Markdown 和离线 HTML，并校验图片文件。只负责组装，不生成图片、不调用模型。',
  inputSchema: articleComposeSchema,
  async execute(input, { storage, resolveImage }) {
    if (input.images.some((image) => !resolveImage(image.assetId)))
      throw new MediaError('IMAGE_INVALID')
    return composeArticle(input, storage, resolveImage)
  },
} satisfies ToolDefinition<ArticleComposeInput, ArticleComposeResult>)
