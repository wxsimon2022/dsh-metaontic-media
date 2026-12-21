import type {
  ArticleComposeInput,
  ArticleComposeResult,
  ToolDefinition,
} from '@metaontic/media-contracts'
import { composeArticle } from '@metaontic/media-core'
import { MediaError } from '@metaontic/media-shared'
import { z } from 'zod/v4'

export const articleComposeSchema = z.strictObject({
  markdown: z
    .string()
    .trim()
    .min(1)
    .max(100_000)
    .describe(
      'Article Markdown, 1–100000 characters; use <!-- media:slot --> markers.',
    ),
  images: z
    .array(
      z.strictObject({
        slot: z
          .string()
          .regex(/^[a-z0-9][a-z0-9-]{0,63}$/)
          .describe('Marker name matching media:slot in Markdown.'),
        assetId: z
          .string()
          .uuid()
          .describe(
            'assetId returned by image_generate or image_edit in this MCP process.',
          ),
        alt: z
          .string()
          .trim()
          .min(1)
          .max(240)
          .describe('Accessible image alt text, 1–240 characters.'),
      }),
    )
    .max(10)
    .describe(
      'Required list of existing image assets to place in the Markdown. Each item links a marker slot to an assetId returned by image_generate or image_edit in this same MCP process and accessible alt text. Up to 10 items; use an empty list when there are no successful images.',
    ),
  failedSlots: z
    .array(z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/))
    .max(10)
    .optional()
    .describe('Slots whose image generation failed; removes those markers.'),
})

export const articleComposeTool = Object.freeze({
  name: 'article_compose',
  description:
    '根据文章正文及已生成的真实图片素材，将对应图片插入语义相关的 Markdown 位置，并组装为可移动的 Markdown 和离线 HTML。适用于公众号文章、产品介绍、品牌软文及其他图文排版；复用已存在素材，不生成图片、不调用模型、不产生模型服务费用。markdown 为必填（1–100000 字符）；images 为必填（0–10 项，每项包含与正文标记对应的 slot、当前 MCP 进程内 image_generate 或 image_edit 返回的 assetId、alt 文本）；failedSlots 可选（最多 10 项），用于移除生成失败的图片标记。返回文章文件路径及组装内容；素材缺失或引用无效时返回错误。',
  inputSchema: articleComposeSchema,
  async execute(input, { storage, resolveImage, articles }) {
    if (input.images.some((image) => !resolveImage(image.assetId)))
      throw new MediaError('IMAGE_INVALID')
    const article = await composeArticle(input, storage, resolveImage)
    articles.set(article.articleId, input)
    return article
  },
} satisfies ToolDefinition<ArticleComposeInput, ArticleComposeResult>)
