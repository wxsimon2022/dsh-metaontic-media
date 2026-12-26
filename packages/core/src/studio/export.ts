import { z } from 'zod/v4'
import { zipSync, strToU8, type Zippable } from 'fflate'
import type { ToolContext } from '@metaontic/media-contracts'
import { MediaError } from '@metaontic/media-shared'
import { ImageService } from '../image/index.js'
import { getArticle, prepareArticleDelivery } from '../article/versions.js'
import { readSavedVideo } from '../video/tasks.js'
import { imageRef, item, invalid, studio, slot } from './store.js'

export const compareRequest = z.strictObject({
  versions: z.array(imageRef).min(2).max(4),
})
export async function compare(
  ctx: ToolContext,
  q: z.infer<typeof compareRequest>,
) {
  const service = new ImageService(undefined, ctx.storage, ctx.assets)
  if (new Set(q.versions.map((v) => v.versionId)).size !== q.versions.length)
    invalid()
  const images = []
  for (const ref of q.versions) {
    const { asset } = await service.readVersion(ref.assetId, ref.versionId)
    if (asset.assetId !== ref.assetId || asset.versionId !== ref.versionId)
      invalid()
    images.push(asset)
  }
  const first = images[0]
  return {
    images,
    comparison: images.map((im, index) => ({
      position: index + 1,
      version: im.version,
      versionId: im.versionId,
      operation: im.operation,
      width: im.width,
      height: im.height,
      format: im.format,
      bytes: im.fileSize,
      widthDelta: im.width - first.width,
      heightDelta: im.height - first.height,
      bytesDelta: im.fileSize - first.fileSize,
    })),
  }
}

export const exportRequest = z.strictObject({
  profileId: z.string().uuid().optional(),
  projectId: z.string().uuid().optional(),
  revision: z.number().int().nonnegative().optional(),
  items: z.array(item).min(1).max(36).optional(),
  confirmed: z.literal(true).describe('仅用户明确要求导出时传 true'),
})
export async function exportKit(
  ctx: ToolContext,
  q: z.infer<typeof exportRequest>,
) {
  if (!ctx.storage.stageBundle) throw new MediaError('STUDIO_UNAVAILABLE')
  let items = q.items
  let calendar: z.infer<typeof slot>[] | undefined
  if (q.profileId || q.projectId || q.revision !== undefined) {
    if (!q.profileId || !q.projectId || items) invalid()
    const { find, db } = await studio(ctx)
    if (db.revision !== q.revision) throw new MediaError('STUDIO_CONFLICT')
    const project = find(q.profileId, q.projectId)
    items = project.items
    calendar = project.calendar
  }
  if (!items?.length && !calendar?.length) invalid()
  // 文件名由固定平台枚举与序号构成；不接收磁盘路径，也不在 ZIP 中包含档案。
  const files: Zippable = {}
  let total = 0
  const add = (name: string, bytes: Uint8Array) => {
    total += bytes.length
    if (!bytes.length || total > 47 * 1024 * 1024)
      throw new MediaError('STUDIO_LIMIT')
    files[name] = bytes
  }
  const service = new ImageService(undefined, ctx.storage, ctx.assets)
  for (const [index, { platform, content }] of (items ?? []).entries()) {
    const stem =
      platform + '/' + String(index + 1).padStart(2, '0') + '-' + content.kind
    switch (content.kind) {
      case 'text':
        add(stem + '.md', strToU8(content.text))
        break
      case 'image': {
        const { asset, data } = await service.readVersion(
          content.assetId,
          content.versionId,
        )
        if (
          asset.assetId !== content.assetId ||
          asset.versionId !== content.versionId ||
          !['jpg', 'png', 'webp'].includes(asset.format)
        )
          invalid()
        add(stem + '.' + asset.format, data)
        break
      }
      case 'article': {
        const a = await getArticle(
          ctx,
          content.versionId,
          content.versionId,
          true,
        )
        if (a.assetId !== content.assetId || a.versionId !== content.versionId)
          invalid()
        const html = await prepareArticleDelivery(ctx, a)
        add(stem + '.html', strToU8(html.html))
        break
      }
      case 'video':
        add(stem + '.mp4', (await readSavedVideo(content.taskId, ctx)).bytes)
        break
    }
  }
  if (calendar?.length)
    add('calendar.json', strToU8(JSON.stringify(calendar, null, 2)))
  const names = Object.keys(files)
  add('manifest.json', strToU8(JSON.stringify({ files: names }, null, 2)))
  const zip = zipSync(files, { level: 0 })
  const delivery = await ctx.storage.stageBundle(crypto.randomUUID(), zip)
  if (delivery.mode === 'unavailable' || delivery.mode === 'native')
    throw new MediaError('STUDIO_UNAVAILABLE')
  return { files: names, delivery }
}
