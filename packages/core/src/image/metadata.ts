import { MediaError } from '@metaontic/media-shared'

// 只读文件头和尺寸，不信任下载地址的扩展名或响应声明的类型。
export function imageMetadata(bytes: Uint8Array) {
  if (bytes.length > 24 * 1024 * 1024) throw new MediaError('IMAGE_INVALID')
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const tag = (offset: number) =>
    String.fromCharCode(...bytes.subarray(offset, offset + 4))
  const result = (extension: string, width: number, height: number) => {
    if (
      !width ||
      !height ||
      width * height > 16_777_216 ||
      Math.max(width, height) > 16384
    )
      throw new MediaError('IMAGE_INVALID')
    return {
      extension,
      hasAlpha:
        extension === 'png'
          ? [4, 6].includes(bytes[25])
          : extension === 'webp'
            ? tag(12) === 'VP8X'
              ? Boolean(bytes[20] & 16)
              : tag(12) === 'VP8L' && Boolean(bytes[24] & 16)
            : false,
      mimeType: extension === 'jpg' ? 'image/jpeg' : 'image/' + extension,
      width,
      height,
    }
  }
  if (
    bytes.length >= 45 &&
    data.getUint32(0) === 0x89504e47 &&
    data.getUint32(4) === 0x0d0a1a0a &&
    tag(12) === 'IHDR' &&
    tag(bytes.length - 8) === 'IEND'
  )
    return result('png', data.getUint32(16), data.getUint32(20))
  if (
    bytes.length > 10 &&
    data.getUint16(0) === 0xffd8 &&
    data.getUint16(bytes.length - 2) === 0xffd9
  ) {
    let offset = 2
    while (offset + 9 < bytes.length && bytes[offset] === 255) {
      const marker = bytes[offset + 1]
      const length = data.getUint16(offset + 2)
      if (length < 2 || offset + length + 2 > bytes.length || marker === 0xda)
        break
      if ([0xc0, 0xc1, 0xc2, 0xc3].includes(marker) && length >= 8)
        return result(
          'jpg',
          data.getUint16(offset + 7),
          data.getUint16(offset + 5),
        )
      offset += 2 + length
    }
  }
  if (
    bytes.length >= 30 &&
    tag(0) === 'RIFF' &&
    tag(8) === 'WEBP' &&
    data.getUint32(4, true) + 8 === bytes.length
  ) {
    if (tag(12) === 'VP8X')
      return result(
        'webp',
        1 + (data.getUint32(24, true) & 0xffffff),
        1 + (data.getUint32(26, true) >>> 8),
      )
    if (tag(12) === 'VP8L' && bytes[20] === 47) {
      const bits = data.getUint32(21, true)
      return result('webp', 1 + (bits & 16383), 1 + ((bits >>> 14) & 16383))
    }
    if (tag(12) === 'VP8 ')
      return result(
        'webp',
        data.getUint16(26, true) & 16383,
        data.getUint16(28, true) & 16383,
      )
  }
  throw new MediaError('IMAGE_INVALID')
}
