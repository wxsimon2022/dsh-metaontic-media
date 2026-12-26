import { z } from 'zod/v4'
import type { ToolContext } from '@metaontic/media-contracts'
import { invalid, platform, studio } from './store.js'

const rate = z.number().min(0).max(100000)
export const planRequest = z.strictObject({
  profileId: z.string().uuid().optional(),
  start: z.iso.date().optional(),
  days: z.number().int().min(1).max(31).optional(),
  topics: z.array(z.string().trim().min(1).max(100)).min(1).max(100).optional(),
  platforms: z.array(platform).min(1).max(6).optional(),
  usage: z
    .strictObject({
      previews: z.number().int().min(0).max(100),
      finals: z.number().int().min(0).max(100),
      videoSeconds: z.number().int().min(0).max(3600),
    })
    .optional(),
  rates: z
    .strictObject({
      currency: z.string().regex(/^[A-Z]{3}$/),
      preview: rate.optional(),
      final: rate.optional(),
      videoSecond: rate.optional(),
    })
    .optional(),
})
const normalize = (s: string) =>
  s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\p{P}\p{Z}\s]/gu, '')
export async function plan(ctx: ToolContext, q: z.infer<typeof planRequest>) {
  if (q.topics || q.start || q.days) {
    if (!q.topics || !q.start || !q.days) invalid()
  } else if (!q.usage) invalid()
  const days = q.days ?? 0
  const local = q.profileId ? await studio(ctx) : undefined
  const previous =
    local && q.profileId
      ? local.projects(q.profileId).flatMap((p) => p.calendar ?? [])
      : []
  const channels = q.platforms ??
    (local && q.profileId
      ? local.account(q.profileId).platforms
      : undefined) ?? ['general']
  if (
    !channels.length ||
    new Set(channels).size !== channels.length ||
    (!q.usage && q.rates)
  )
    invalid()
  const seen = new Set(previous.map((s) => normalize(s.topic)))
  const duplicates: string[] = [],
    topics: string[] = []
  for (const t of q.topics ?? []) {
    const key = normalize(t)
    if (!key) invalid()
    if (seen.has(key)) duplicates.push(t)
    else topics.push(t)
    seen.add(key)
  }
  const calendar = []
  for (let i = 0; i < days && i < topics.length; i++) {
    const date = new Date(Date.parse(q.start ?? invalid()) + 86400000 * i)
      .toISOString()
      .slice(0, 10)
    if (!z.iso.date().safeParse(date).success) invalid()
    for (const channel of channels)
      calendar.push({
        date,
        platform: channel,
        topic: topics[i],
        status: 'idea',
      })
  }
  const r = q.rates,
    u = q.usage
  const estimate =
    r &&
    u &&
    (!u.previews || r.preview !== undefined) &&
    (!u.finals || r.final !== undefined) &&
    (!u.videoSeconds || r.videoSecond !== undefined)
      ? {
          currency: r.currency,
          amount: Number(
            (
              (r.preview ?? 0) * u.previews +
              (r.final ?? 0) * u.finals +
              (r.videoSecond ?? 0) * u.videoSeconds
            ).toFixed(4),
          ),
          source: 'user-rates',
        }
      : null
  return {
    calendar,
    duplicates,
    unfilledDays: Math.max(0, days - topics.length),
    remaining: topics.slice(days),
    usage: u ?? null,
    estimate,
  }
}
