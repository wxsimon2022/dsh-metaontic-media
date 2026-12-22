import { decode, encode } from 'fast-png'
import jpeg from 'jpeg-js'
import { MediaError } from '@metaontic/media-shared'
import { imageMetadata } from './metadata.js'

export function pixels(bytes: Uint8Array) {
  const meta = imageMetadata(bytes)
  if (meta.extension === 'webp') throw new MediaError('IMAGE_UNSUPPORTED')
  try {
    if (meta.extension === 'jpg')
      return jpeg.decode(bytes, {
        useTArray: true,
        tolerantDecoding: false,
        maxResolutionInMP: 16,
        maxMemoryUsageInMB: 192,
      })
    const image = decode(bytes, { checkCrc: true })
    const { width, height, channels, data } = image
    if (
      image.depth !== 8 ||
      image.palette ||
      data.length !== width * height * channels
    )
      throw new MediaError('IMAGE_UNSUPPORTED')
    const rgba = new Uint8Array(width * height * 4)
    for (let i = 0; i < width * height; i++) {
      const k = i * channels
      rgba[i * 4] = data[k]
      rgba[i * 4 + 1] = data[k + (channels >= 3 ? 1 : 0)]
      rgba[i * 4 + 2] = data[k + (channels >= 3 ? 2 : 0)]
      rgba[i * 4 + 3] = channels % 2 === 0 ? data[k + channels - 1] : 255
    }
    return { data: rgba, width, height }
  } catch (e) {
    if (e instanceof MediaError) throw e
    throw new MediaError('IMAGE_INVALID')
  }
}

// 保持统一缩放因子，默认补透明边。只有明确选择 cover 才允许中心裁切。
export function resize(
  bytes: Uint8Array,
  width: number,
  height: number,
  fit: 'contain' | 'cover',
) {
  const src = pixels(bytes)
  const scale = (fit === 'cover' ? Math.max : Math.min)(
    width / src.width,
    height / src.height,
  )
  const output = new Uint8Array(width * height * 4)
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const u = (x + 0.5 - width / 2) / scale + src.width / 2
      const v = (y + 0.5 - height / 2) / scale + src.height / 2
      if (u < 0 || v < 0 || u >= src.width || v >= src.height) continue
      const a = Math.max(0, u - 0.5),
        b = Math.max(0, v - 0.5),
        i = Math.floor(a),
        j = Math.floor(b)
      const right = Math.min(i + 1, src.width - 1),
        bottom = Math.min(j + 1, src.height - 1)
      const dx = a - i,
        dy = b - j
      for (let c = 0; c < 4; c++) {
        const sample = (r: number) =>
          src.data[(r * src.width + i) * 4 + c] * (1 - dx) +
          src.data[(r * src.width + right) * 4 + c] * dx
        output[(y * width + x) * 4 + c] = Math.round(
          sample(j) * (1 - dy) + sample(bottom) * dy,
        )
      }
    }
  return encode({ width, height, data: output, channels: 4 })
}

// 解码库会缓存全部解压数据。先流式核对 IDAT 大小，避免小尺寸文件携带异常膨胀的数据。
export async function validatePixels(bytes: Uint8Array) {
  const { extension, width, height } = imageMetadata(bytes)
  if (extension === 'png') {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    const channels = ({ 0: 1, 2: 3, 4: 2, 6: 4 } as Record<number, number>)[
      bytes[25]
    ]
    if (bytes[24] !== 8 || !channels || bytes[28] !== 0)
      throw new MediaError('IMAGE_UNSUPPORTED')
    const chunks: Uint8Array<ArrayBuffer>[] = []
    for (let pos = 8; pos < bytes.length;) {
      if (pos + 12 > bytes.length) throw new MediaError('IMAGE_INVALID')
      const length = view.getUint32(pos)
      const tag = String.fromCharCode(...bytes.subarray(pos + 4, pos + 8))
      if (
        pos + 12 + length > bytes.length ||
        (tag === 'IHDR' && (pos !== 8 || length !== 13))
      )
        throw new MediaError('IMAGE_INVALID')
      if (['acTL', 'fcTL', 'fdAT', 'tRNS', 'zTXt', 'iTXt'].includes(tag))
        throw new MediaError('IMAGE_UNSUPPORTED')
      if (tag === 'IDAT')
        chunks.push(new Uint8Array(bytes.subarray(pos + 8, pos + 8 + length)))
      pos += 12 + length
    }
    const expected = height * (width * channels + 1)
    try {
      let total = 0
      const reader = new Blob(chunks)
        .stream()
        .pipeThrough(new DecompressionStream('deflate'))
        .getReader()
      for (;;) {
        const { value, done } = await reader.read()
        if (done) break
        total += value.byteLength
        if (total > expected) {
          await reader.cancel()
          throw new Error()
        }
      }
      if (total !== expected) throw new Error()
    } catch {
      throw new MediaError('IMAGE_INVALID')
    }
  }
  pixels(bytes)
}

// 保持像素尺寸。已有透明像素时禁止静默转成不透明 JPEG。
export function compress(bytes: Uint8Array, maxBytes: number) {
  if (bytes.byteLength <= maxBytes) return bytes
  const source = pixels(bytes)
  if (source.data.some((alpha, index) => index % 4 === 3 && alpha !== 255)) {
    const png = encode({ ...source, channels: 4 }, { zlib: { level: 9 } })
    if (png.length <= maxBytes) return png
  } else {
    for (const quality of [95, 85, 70, 55, 40, 25, 12]) {
      const jpegBytes = jpeg.encode(source, quality).data
      if (jpegBytes.length <= maxBytes) return jpegBytes
    }
  }
  throw new MediaError('IMAGE_BYTE_LIMIT')
}

// 传输预览独立于成品，始终从已保存的文件生成，不修改素材或追加版本。
// 最大原图大小及解码像素上限由 imageMetadata/validatePixels 保守限制。
export async function imagePreview(bytes: Uint8Array, limit: number) {
  const meta = imageMetadata(bytes)
  if (bytes.length <= limit) return { bytes, mimeType: meta.mimeType }
  await validatePixels(bytes)
  for (const edge of [768, 512, 384, 256]) {
    const scale = Math.min(1, edge / Math.max(meta.width, meta.height))
    const width = Math.max(1, Math.floor(meta.width * scale))
    const height = Math.max(1, Math.floor(meta.height * scale))
    const result = resize(bytes, width, height, 'contain')
    if (result.length <= limit) return { bytes: result, mimeType: 'image/png' }
  }
  throw new MediaError('IMAGE_BYTE_LIMIT')
}
