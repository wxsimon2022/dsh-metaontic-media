import { MediaError } from '@metaontic/media-shared'

const marker = /^<!--\s*media:([a-z0-9][a-z0-9-]{0,63})\s*-->$/

export function validateArticleMarkers(
  markdown: string,
  slots: readonly string[],
) {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n')
  const markers = new Map<string, number>()
  for (let index = 0; index < lines.length; index++) {
    const match = marker.exec(lines[index] ?? '')
    if (!match) continue
    const slot = match[1]!
    if (markers.has(slot)) throw new MediaError('INVALID_ARGUMENT')
    if (lines[index - 1]?.trim() || lines[index + 1]?.trim())
      throw new MediaError('INVALID_ARGUMENT')
    const before = lines[index - 2] ?? ''
    const coverHeading = slot === 'cover' && /^\s*#\s+/.test(before)
    if (
      !before.trim() ||
      (!coverHeading && /^\s*(?:#{1,6}\s|[-*+]\s|\d+[.)]\s|>)/.test(before))
    )
      throw new MediaError('INVALID_ARGUMENT')
    markers.set(slot, index)
  }
  if (markers.size !== slots.length || slots.some((slot) => !markers.has(slot)))
    throw new MediaError('INVALID_ARGUMENT')
  const cover = markers.get('cover')
  if (
    cover !== undefined &&
    (lines[0]?.startsWith('# ') !== true ||
      lines[cover - 2]?.startsWith('# ') !== true)
  )
    throw new MediaError('INVALID_ARGUMENT')
  if ([...markdown.matchAll(/<!--\s*media:/g)].length !== markers.size)
    throw new MediaError('INVALID_ARGUMENT')
  return markers
}
