import { MediaError, videoProfile } from '@metaontic/media-shared'

// 仅接受结构完整、包含视频轨道和媒体数据的 MP4 容器。
// 不声称已解码或实测帧率、尺寸、声音、时长。
export function validateVideo(bytes: Uint8Array) {
  if (!bytes.length || bytes.length > videoProfile.outputBytes)
    throw new MediaError('VIDEO_INVALID')
  const view = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  function boxes(start: number, end: number) {
    const result: { type: string; start: number; end: number }[] = []
    while (start < end) {
      if (end - start < 8 || result.length >= 8192)
        throw new MediaError('VIDEO_INVALID')
      const length = view.readUInt32BE(start)
      const type = view.toString('ascii', start + 4, start + 8)
      const header = length === 1 ? 16 : 8
      if (end - start < header) throw new MediaError('VIDEO_INVALID')
      const size =
        length === 1
          ? Number(view.readBigUInt64BE(start + 8))
          : length || end - start
      if (!Number.isSafeInteger(size) || size < header || size > end - start)
        throw new MediaError('VIDEO_INVALID')
      result.push({ type, start: start + header, end: start + size })
      start += size
    }
    return result
  }
  const top = boxes(0, bytes.length)
  const movie = top.find((b) => b.type === 'moov')
  if (
    !movie ||
    !top.some((b) => b.type === 'ftyp' && b.end - b.start >= 8) ||
    !top.some((b) => b.type === 'mdat' && b.end > b.start)
  )
    throw new MediaError('VIDEO_INVALID')
  const videoTrack = boxes(movie.start, movie.end)
    .filter((b) => b.type === 'trak')
    .some((track) =>
      boxes(track.start, track.end)
        .filter((b) => b.type === 'mdia')
        .some((media) =>
          boxes(media.start, media.end).some(
            (h) =>
              h.type === 'hdlr' &&
              h.end - h.start >= 12 &&
              view.toString('ascii', h.start + 8, h.start + 12) === 'vide',
          ),
        ),
    )
  if (!videoTrack) throw new MediaError('VIDEO_INVALID')
}
