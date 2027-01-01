import { layout } from '../image/design-schema.js'
import { z } from 'zod/v4'
import type { ToolContext } from '@metaontic/media-contracts'
import { MediaError } from '@metaontic/media-shared'
import { ImageService } from '../image/index.js'

export function invalid(): never {
  throw new MediaError('INVALID_ARGUMENT')
}
export const platform = z.enum([
  'wechat',
  'rednote',
  'douyin',
  'channels',
  'moments',
  'general',
])
export const imageRef = z.strictObject({
  assetId: z.string().uuid(),
  versionId: z.string().uuid(),
})
const label = z.string().trim().min(1).max(100)
export const copy = z.string().trim().min(1).max(24000)
const words = z.array(label).max(30)
export const profile = z.strictObject({
  name: label,
  niche: label.optional(),
  audience: label.optional(),
  voice: z.string().max(500).optional(),
  platforms: z.array(platform).max(6).optional(),
  avoid: words.optional(),
  products: words.optional(),
  brand: z
    .strictObject({
      name: label,
      colors: words.optional(),
      fonts: words.optional(),
      style: z.string().max(500).optional(),
      slogan: label.optional(),
      references: z
        .array(
          imageRef.extend({
            role: z.enum(['logo', 'person', 'product', 'background', 'style']),
            label,
          }),
        )
        .max(20)
        .optional(),
    })
    .optional(),
})
export const slot = z.strictObject({
  date: z.iso.date(),
  platform,
  topic: label,
  status: z.enum(['idea', 'draft', 'ready', 'published']).optional(),
})
export const item = z.strictObject({
  platform,
  content: z.discriminatedUnion('kind', [
    imageRef.extend({ kind: z.literal('image') }),
    imageRef.extend({ kind: z.literal('article') }),
    z.strictObject({ kind: z.literal('video'), taskId: z.string().uuid() }),
    z.strictObject({ kind: z.literal('text'), text: copy }),
  ]),
})
export const project = z.strictObject({
  name: label,
  designs: z
    .array(z.strictObject({ name: label, layout }))
    .max(12)
    .optional(),
  brief: z.string().max(1500).optional(),
  favorite: z.boolean().optional(),
  calendar: z.array(slot).max(186).optional(),
  items: z.array(item).max(36).optional(),
})
const uuid = z.string().uuid()
const edit = {
  revision: z
    .number()
    .int()
    .nonnegative()
    .optional()
    .describe('写入必须携带上次读取的 revision'),
  confirmed: z
    .literal(true)
    .optional()
    .describe('用户明确同意保存或切换后传 true'),
}
export const profileRequest = z.strictObject({
  action: z.enum(['list', 'get', 'save', 'activate']),
  profileId: uuid.optional(),
  data: profile.optional(),
  ...edit,
})
export const projectRequest = z.strictObject({
  action: z.enum(['list', 'get', 'save']),
  profileId: uuid,
  projectId: uuid.optional(),
  data: project.optional(),
  query: label.optional(),
  favoritesOnly: z.boolean().optional(),
  ...edit,
})
const state = z.strictObject({
  revision: z.number().int().nonnegative(),
  active: uuid.optional(),
  profiles: z.array(profile.extend({ id: uuid })).max(30),
  projects: z.array(project.extend({ id: uuid, profileId: uuid })).max(200),
})
type State = z.infer<typeof state>
const limit = 2 * 1024 * 1024
// 每次完整提交占用一个独立修订号，跨进程竞争由 writeOnce 裁决。只读最新快照，不向模型暴露存储路径。
export async function studio(ctx: ToolContext) {
  const store = ctx.storage
  const scope = store.studioScope ?? 'local'
  if (!/^[a-z0-9]{1,64}$/.test(scope) || !store.writeOnce)
    throw new MediaError('STUDIO_UNAVAILABLE')
  const file = (n: number) => 'studio/' + scope + '/' + n + '.json'
  let low = 0,
    high = 1
  while (await store.exists(file(high))) {
    low = high
    high *= 2
    if (!Number.isSafeInteger(high)) throw new MediaError('STUDIO_LIMIT')
  }
  while (high - low > 1) {
    const mid = Math.floor((high + low) / 2)
    if (await store.exists(file(mid))) low = mid
    else high = mid
  }
  let db: State = { revision: 0, profiles: [], projects: [] }
  if (low) {
    const path = file(low)
    const bytes = store.readPreview
      ? await store.readPreview(path, limit)
      : await store.read(path)
    if (!bytes || bytes.length > limit)
      throw new MediaError('PREFERENCES_READ_FAILED')
    db = state.parse(
      JSON.parse(new TextDecoder('utf8', { fatal: true }).decode(bytes)),
    )
    if (db.revision !== low) throw new MediaError('PREFERENCES_READ_FAILED')
  }
  async function save(input: { revision?: number; confirmed?: true }) {
    if (!input.confirmed || input.revision === undefined) invalid()
    if (input.revision !== low) throw new MediaError('STUDIO_CONFLICT')
    db.revision = low + 1
    const raw = JSON.stringify(db)
    if (
      /(?:sk-[a-z0-9_-]{20,}|bearer\s+\S+|(?:api[_-]?key|password|token)\s*[:=]|[?&](?:aff|affiliate)=)/i.test(
        raw,
      )
    )
      invalid()
    const bytes = new TextEncoder().encode(raw)
    if (bytes.length > limit || !state.safeParse(db).success)
      throw new MediaError('STUDIO_LIMIT')
    if (!(await store.writeOnce!(file(db.revision), bytes)))
      throw new MediaError('STUDIO_CONFLICT')
  }
  function account(id: string) {
    return db.profiles.find((a) => a.id === id) ?? invalid()
  }
  function projects(id: string) {
    account(id)
    return db.projects.filter((p) => p.profileId === id)
  }
  function find(id: string, pid: string) {
    return projects(id).find((p) => p.id === pid) ?? invalid()
  }
  return { db, save, account, projects, find }
}

export async function profiles(
  ctx: ToolContext,
  q: z.infer<typeof profileRequest>,
) {
  const { db, account, save } = await studio(ctx)
  if (q.action !== 'save' && q.data) invalid()
  if (q.action === 'list')
    return {
      revision: db.revision,
      active: db.active ?? null,
      profiles: db.profiles.map(({ id, name }) => ({ id, name })),
    }
  let id = q.profileId
  if (q.action === 'save') {
    const data = q.data ?? invalid()
    const service = new ImageService(undefined, ctx.storage, ctx.assets)
    for (const ref of data.brand?.references ?? [])
      await service.get(ref.assetId, ref.versionId)
    if (id) Object.assign(account(id), data)
    else {
      id = crypto.randomUUID()
      db.profiles.push({ id, ...data })
      db.active ??= id
    }
    await save(q)
  } else if (q.action === 'activate') {
    account(id ?? invalid())
    db.active = id
    await save(q)
  }
  const selected = id ?? db.active
  return {
    revision: db.revision,
    active: db.active ?? null,
    profile: selected ? account(selected) : null,
  }
}

export async function projects(
  ctx: ToolContext,
  q: z.infer<typeof projectRequest>,
) {
  const { db, projects, find, save } = await studio(ctx)
  const entries = projects(q.profileId)
  if (q.action !== 'save' && q.data) invalid()
  if (q.action === 'list') {
    const key = q.query?.toLowerCase() ?? ''
    return {
      revision: db.revision,
      projects: entries
        .filter(
          (p) =>
            (!q.favoritesOnly || p.favorite) &&
            [p.name, p.brief, ...(p.calendar ?? []).map((s) => s.topic)]
              .join(' ')
              .toLowerCase()
              .includes(key),
        )
        .map(({ id, name, favorite, calendar, items }) => ({
          id,
          name,
          favorite: !!favorite,
          slots: calendar?.length ?? 0,
          items: items?.length ?? 0,
        })),
    }
  }
  let id = q.projectId
  if (q.action === 'save') {
    const data = q.data ?? invalid()
    const service = new ImageService(undefined, ctx.storage, ctx.assets)
    for (const { layout } of data.designs ?? []) {
      const refs = [
        layout.base,
        ...layout.layers.flatMap((l) =>
          l.kind === 'image' ? [l.source, ...(l.mask ? [l.mask] : [])] : [],
        ),
      ]
      for (const ref of refs) {
        const asset = await service.get(ref.assetId, ref.versionId)
        if (asset.assetId !== ref.assetId || asset.versionId !== ref.versionId)
          invalid()
      }
    }
    if (id) Object.assign(find(q.profileId, id), data)
    else {
      id = crypto.randomUUID()
      db.projects.push({ id, profileId: q.profileId, ...data })
    }
    await save(q)
  }
  return { revision: db.revision, project: find(q.profileId, id ?? invalid()) }
}
