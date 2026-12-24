import type {
  ToolContext,
  AssetVersion,
  ImageAsset,
} from '@metaontic/media-contracts'
import { MediaError, videoRegistry } from '@metaontic/media-shared'
import { AssetRepository } from './repository.js'
import { localVideoTask } from '../video/tasks.js'

type Type = 'image' | 'article' | 'video'
type Entry = AssetVersion &
  Partial<Pick<ImageAsset, 'width' | 'height' | 'modelName'>> & {
    title?: string
  }
type Bookmark = { favorite: boolean; label?: string }
const memory = new WeakMap<ToolContext['assets'], Map<string, Bookmark>>()
function bookmarks(ctx: ToolContext) {
  let map = memory.get(ctx.assets)
  if (!map) {
    map = new Map()
    memory.set(ctx.assets, map)
  }
  return map
}
function summary(
  type: Exclude<Type, 'video'>,
  entry: Entry,
  mark: Partial<Bookmark> = {},
) {
  const {
    assetId,
    versionId,
    version,
    createdAt,
    operation,
    modelName,
    width,
    height,
  } = entry
  const title =
    mark.label ||
    entry.title ||
    (type === 'article'
      ? '文章'
      : [modelName || '图片', width + '×' + height].join(' '))
  return {
    type,
    assetId,
    versionId,
    version,
    createdAt,
    operation,
    title,
    favorite: !!mark.favorite,
    ...(type === 'article'
      ? { articleId: versionId }
      : { width, height, modelName, editSource: { assetId, versionId } }),
  }
}
function cached(ctx: ToolContext) {
  const rows = new Map<string, ReturnType<typeof summary>>()
  for (const [id, image] of ctx.assets)
    if (id === image.assetId)
      rows.set(id, summary('image', image, bookmarks(ctx).get(id)))
  for (const item of ctx.articles.values()) {
    const entry = (item as { memoryEntry?: Entry }).memoryEntry
    if (entry)
      rows.set(
        entry.assetId,
        summary('article', entry, bookmarks(ctx).get(entry.assetId)),
      )
  }
  return rows
}
async function videoSummary(
  ctx: ToolContext,
  id: string,
  expectedAccount?: string,
) {
  const task = await localVideoTask(id, ctx, expectedAccount)
  if (!task) return
  const store = ctx.storage.manifests
  const first = await store?.read(id, 1)
  const mark =
    store && first
      ? await new AssetRepository<Entry>(store, 'video').get(id)
      : bookmarks(ctx).get(id)
  const modelName =
    videoRegistry.find((m) => m.id === task.requested.model)?.displayName ??
    '视频'
  return {
    type: 'video' as const,
    assetId: task.taskId,
    versionId: task.taskId,
    version: 1,
    taskId: task.taskId,
    createdAt: task.createdAt,
    operation: 'generate' as const,
    title: mark?.label || modelName,
    favorite: !!mark?.favorite,
    modelName,
    requested: task.requested,
    status: task.status,
    phase: task.phase,
    ...('retryable' in task ? { retryable: task.retryable } : {}),
  }
}
async function lookup(
  ctx: ToolContext,
  id: string,
  allowVideo = true,
  expectedAccount?: string,
) {
  const store = ctx.storage.manifests
  if (!store)
    return (
      cached(ctx).get(id) ??
      (allowVideo ? videoSummary(ctx, id, expectedAccount) : undefined)
    )
  const first = await store.read(id, 1)
  if (!first)
    return allowVideo ? videoSummary(ctx, id, expectedAccount) : undefined
  const { type, entry } = JSON.parse(first)
  if (type === 'video')
    return allowVideo ? videoSummary(ctx, id, expectedAccount) : undefined
  // 文章模板与资产共用存储目录，模板不作为独立作品展示。
  if (!entry || (type !== 'article' && type !== 'image')) return
  const state = await new AssetRepository<Entry>(store, type).get(id)
  const current = state.versions.find(
    (v) => v.versionId === state.currentVersionId,
  )
  if (current) {
    if (type === 'article' && !current.title) {
      const raw = await store.read(current.versionId, 1)
      if (raw)
        current.title = JSON.parse(raw)
          .markdown?.split('\n')
          .find((line: string) => line.trim())
          ?.replace(/^#+\s*/, '')
          .slice(0, 100)
    }
    return summary(type, current, state)
  }
}
export async function historyItem(ctx: ToolContext, id: string) {
  const row = await lookup(ctx, id)
  if (!row) throw new MediaError('INVALID_ARGUMENT')
  return row
}
export async function favoriteItem(
  ctx: ToolContext,
  id: string,
  mark: Bookmark,
) {
  const row = await historyItem(ctx, id)
  const store = ctx.storage.manifests
  if (store) {
    const repo = new AssetRepository<Entry>(store, row.type)
    if (row.type === 'video' && !(await store.read(id, 1))) {
      await repo.update(
        id,
        id,
        {
          assetId: id,
          versionId: id,
          version: 1,
          parentVersionId: null,
          createdAt: row.createdAt,
          operation: 'generate',
        },
        undefined,
        (old, next) =>
          old.assetId === next.assetId && old.createdAt === next.createdAt,
      )
    }
    await repo.update(id, row.versionId, undefined, mark)
  } else
    bookmarks(ctx).set(id, {
      favorite: mark.favorite,
      label: mark.label ?? bookmarks(ctx).get(id)?.label,
    })
  return historyItem(ctx, id)
}
interface Filter {
  type?: Type
  taskStatus?: 'running' | 'unknown' | 'failed' | 'cancelled' | 'succeeded'
  query?: string
  favorite?: boolean
  page?: number
  pageSize?: number
  from?: string
  to?: string
}
export async function historyList(ctx: ToolContext, filter: Filter) {
  const {
    page = 1,
    pageSize = 10,
    type,
    query,
    favorite,
    from,
    to,
    taskStatus,
  } = filter
  const start = from ? Date.parse(from) : -Infinity,
    end = to ? Date.parse(to) : Infinity
  if (!(start < end)) throw new MediaError('INVALID_ARGUMENT')
  const rows: NonNullable<Awaited<ReturnType<typeof lookup>>>[] = []
  let skipped = 0
  const store = ctx.storage.manifests
  const videoAccount =
    !type || type === 'video'
      ? await ctx.videoClient?.account().catch(() => undefined)
      : undefined
  const ids = new Set(
    store?.listIds ? await store.listIds() : cached(ctx).keys(),
  )
  if (videoAccount && ctx.storage.listVideoTaskIds) {
    try {
      for (const id of await ctx.storage.listVideoTaskIds()) ids.add(id)
    } catch {
      skipped++
    }
  }
  const allIds = [...ids]
  for (let i = 0; i < allIds.length; i += 8) {
    const batch = await Promise.allSettled(
      allIds
        .slice(i, i + 8)
        .map((id) => lookup(ctx, id, !!videoAccount, videoAccount)),
    )
    for (const item of batch)
      if (item.status === 'rejected') skipped++
      else if (item.value) rows.push(item.value)
  }
  const sameVideoAccount =
    videoAccount &&
    (await ctx.videoClient?.account().catch(() => undefined)) === videoAccount
  const hits = rows
    .filter((row) => {
      const date = Date.parse(row.createdAt)
      return (
        date >= start &&
        date < end &&
        (!type || type === row.type) &&
        (row.type !== 'video' || sameVideoAccount) &&
        (!taskStatus || ('status' in row && row.status === taskStatus)) &&
        (favorite === undefined || favorite === row.favorite) &&
        (!query ||
          [row.title, 'modelName' in row ? row.modelName : '', row.assetId]
            .join(' ')
            .toLowerCase()
            .includes(query.toLowerCase()))
      )
    })
    .sort(
      (a, b) =>
        b.createdAt.localeCompare(a.createdAt) ||
        a.assetId.localeCompare(b.assetId),
    )
  return {
    page,
    pageSize,
    total: hits.length,
    skipped,
    items: hits.slice((page - 1) * pageSize, page * pageSize),
  }
}
