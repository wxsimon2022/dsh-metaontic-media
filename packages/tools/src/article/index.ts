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
          .describe('assetId returned by image_generate in this MCP process.'),
        alt: z
          .string()
          .trim()
          .min(1)
          .max(240)
          .describe('Accessible image alt text, 1–240 characters.'),
      }),
    )
    .max(10),
  failedSlots: z
    .array(z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/))
    .max(10)
    .optional()
    .describe('Slots whose image generation failed; removes those markers.'),
})

export const articleComposeTool = Object.freeze({
  name: 'article_compose',
  description:
    '将文章中的 <!-- media:slot --> 标记与本次 MCP 进程内已生成的图片 assetId 确定性组装为可移动的 Markdown 和离线 HTML，并校验素材文件。只负责组装，不生成图片、不调用模型、不产生模型服务费用。输入：markdown 必填（最多 100000 字符）；images 可选数组，元素包含 slot、assetId、alt（最多 10 项）；failedSlots 可选，用于移除生成失败图片的标记（最多 10 项）。返回文章文件路径和组装后的 Markdown/HTML 信息。assetId 仅在生成图片的同一 MCP 进程内有效；素材不存在或引用无效时返回错误。',
  inputSchema: articleComposeSchema,
  async execute(input, { storage, resolveImage }) {
    if (input.images.some((image) => !resolveImage(image.assetId)))
      throw new MediaError('IMAGE_INVALID')
    return composeArticle(input, storage, resolveImage)
  },
} satisfies ToolDefinition<ArticleComposeInput, ArticleComposeResult>)
