import { z } from 'zod/v4'
import type { ToolDefinition } from '@metaontic/media-contracts'
import {
  articleHistory,
  getArticle,
  restoreArticle,
  replaceArticleImage,
} from '@metaontic/media-core'

const articleId = z
  .string()
  .uuid()
  .describe('同一工作区文章的任一版本 articleId。替图时明确作为父版本。')
const versionId = z
  .string()
  .uuid()
  .describe('article_history 返回的该文章版本 ID。')
const history = z.strictObject({ articleId })
const get = history.extend({
  versionId: versionId
    .optional()
    .describe('文章版本 ID，省略读取当前选中版本。'),
})
const restore = history.extend({ versionId })
const replace = history.extend({
  slot: z
    .string()
    .regex(/^[a-z0-9][a-z0-9-]{0,63}$/)
    .describe('已有配图或待补图的位置，例如 cover。'),
  assetId: z.string().uuid().describe('已保存图片的 assetId。'),
  versionId: z
    .string()
    .uuid()
    .describe('用户选择的图片版本 ID，不能使用文章版本 ID。'),
  alt: z
    .string()
    .trim()
    .min(1)
    .max(240)
    .optional()
    .describe('图片说明，默认沿用原说明。'),
})
export const articleVersionTools = [
  {
    name: 'article_history',
    description: '免费查询同一篇文章的全部版本、父版本及当前指针，不改变内容。',
    inputSchema: history,
    execute(input, ctx) {
      return articleHistory(ctx, history.parse(input).articleId)
    },
  },
  {
    name: 'article_get',
    description:
      '免费读取文章当前或指定版本的 Markdown、文件位置、配图槽及已绑定图片版本。',
    inputSchema: get,
    execute(input, ctx) {
      const a = get.parse(input)
      return getArticle(ctx, a.articleId, a.versionId)
    },
  },
  {
    name: 'article_restore',
    description:
      '仅在用户明确要求恢复文章时切换到指定版本，保留所有历史，不生图、不收费。',
    inputSchema: restore,
    execute(input, ctx) {
      const a = restore.parse(input)
      return restoreArticle(ctx, a.articleId, a.versionId)
    },
  },
  {
    name: 'article_image_replace',
    description:
      '用户确认采用已保存的图片后，替换或补齐指定位置并保存文章新版本。仅本地合成，不生图、不收费。',
    inputSchema: replace,
    execute(input, ctx) {
      return replaceArticleImage(ctx, replace.parse(input))
    },
  },
] satisfies ToolDefinition[]
