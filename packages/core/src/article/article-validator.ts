import { MediaError } from '@metaontic/media-shared'

export function removeFailedMarkers(
  markdown: string,
  failedSlots: readonly string[],
  positions = new Map<string, number>(),
) {
  const remaining = new Set(failedSlots)
  const result = markdown.replace(
    /<!--[ \t]*media:([a-z0-9][a-z0-9-]{0,63})[ \t]*-->/g,
    (token, slot: string, offset: number) => {
      if (positions.has(slot))
        throw new MediaError('INVALID_ARGUMENT', undefined, {
          duplicateLine: markdown.slice(0, offset).split('\n').length,
        })
      positions.set(slot, positions.size + 1)
      return remaining.delete(slot) ? '' : token
    },
  )
  if (remaining.size)
    throw new MediaError('INVALID_ARGUMENT', undefined, {
      failedIndex: failedSlots.findIndex((slot) => remaining.has(slot)),
    })
  return result
}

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
    if (markers.has(slot))
      throw new MediaError('INVALID_ARGUMENT', undefined, {
        duplicateLine: index + 1,
      })
    if (lines[index - 1]?.trim() || lines[index + 1]?.trim())
      throw new MediaError('INVALID_ARGUMENT', undefined, {
        markerLine: index + 1,
      })
    const before = lines[index - 2] ?? ''
    const coverHeading = slot === 'cover' && /^\s*#\s+/.test(before)
    if (
      !before.trim() ||
      (!coverHeading && /^\s*(?:#{1,6}\s|[-*+]\s|\d+[.)]\s|>)/.test(before))
    )
      throw new MediaError('INVALID_ARGUMENT', undefined, {
        markerLine: index + 1,
      })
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
    throw new MediaError('INVALID_ARGUMENT', undefined, {
      coverLine: cover + 1,
    })
  if ([...markdown.matchAll(/<!--\s*media:/g)].length !== markers.size)
    throw new MediaError('INVALID_ARGUMENT')
  return markers
}
