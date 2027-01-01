import { encode } from 'fast-png'
import jpeg from 'jpeg-js'
import type { z } from 'zod/v4'
import type { ToolContext, ImageAsset } from '@metaontic/media-contracts'
import { MediaError } from '@metaontic/media-shared'
import { ImageService } from './index.js'
import { studio, invalid } from '../studio/store.js'
import { pixels, resize, validatePixels } from './resize.js'
import { designRequest } from './design-schema.js'
import { draw } from './typography.js'
import { review } from './review.js'
export { designRequest }
type Raster = ReturnType<typeof pixels>
function blend(dst: Raster, src: Uint8Array, w: number, x: number, y: number) {
  for (let i = 0; i < src.length; i += 4) {
    const alpha = src[i + 3] / 255
    if (!alpha) continue
    const j = 4 * ((y + Math.floor(i / 4 / w)) * dst.width + x + ((i / 4) % w))
    const bottom = ((1 - alpha) * dst.data[j + 3]) / 255
    for (let k = 0; k < 3; k++)
      dst.data[j + k] = Math.round(
        (src[i + k] * alpha + dst.data[j + k] * bottom) / (alpha + bottom),
      )
    dst.data[j + 3] = Math.round((alpha + bottom) * 255)
  }
}
export async function design(
  ctx: ToolContext,
  q: z.infer<typeof designRequest>,
) {
  const service = new ImageService(undefined, ctx.storage, ctx.assets)
  const colors = q.profileId
    ? ((await studio(ctx)).account(q.profileId).brand?.colors ?? [])
    : []
  const margin = q.safeMargin ?? 0.05
  const images: ImageAsset[] = []
  const reports = []
  const warnings: string[] = []
  const read = async (ref: { assetId: string; versionId: string }) => {
    const { asset, data } = await service.readVersion(
      ref.assetId,
      ref.versionId,
    )
    if (asset.assetId !== ref.assetId || asset.versionId !== ref.versionId)
      invalid()
    await validatePixels(data)
    return { asset, data }
  }
  if (q.action === 'review') {
    if (!q.versions || q.layout || q.safeMargin !== undefined) invalid()
    let first: Raster | undefined
    for (const ref of q.versions) {
      const { asset, data } = await read(ref)
      const raster = pixels(data)
      first ??= raster
      reports.push(review(raster, first, colors))
      images.push(asset)
    }
    return { images, reports, warnings }
  }
  const layout = q.layout
  if (!layout || q.versions) invalid()
  const { asset, data } = await read(layout.base)
  const canvas = pixels(data)
  const { width, height } = canvas
  if (width * height * layout.layers.length > 64000000)
    throw new MediaError('STUDIO_LIMIT')
  const text = layout.layers.some((layer) => layer.kind === 'text')
  const font = text
    ? await ctx.storage.readDesignFont?.(layout.font ?? 'sans')
    : undefined
  if (text && !font) throw new MediaError('IMAGE_UNSUPPORTED')
  const layers = []
  for (const [i, layer] of layout.layers.entries()) {
    let box
    if (layer.kind === 'image') {
      const { x, y, width: w, height: h } = layer
      if (x + w > width || y + h > height) invalid()
      const source = await read(layer.source)
      const raster = pixels(resize(source.data, w, h, 'contain'))
      if (layer.mask) {
        const mask = await read(layer.mask)
        if (
          mask.asset.width !== w ||
          mask.asset.height !== h ||
          !mask.asset.hasAlpha
        )
          invalid()
        const alpha = pixels(mask.data).data
        for (let j = 3; j < alpha.length; j += 4)
          raster.data[j] = Math.round((raster.data[j] * alpha[j]) / 255)
      }
      blend(canvas, raster.data, w, x, y)
      box = { x, y, width: w, height: h }
    } else {
      const result = await draw(layer, width, height, font)
      box = result.box
      if (
        box.x < 0 ||
        box.y < 0 ||
        box.x + box.width > width ||
        box.y + box.height > height
      )
        invalid()
      blend(canvas, result.data, width, 0, 0)
    }
    if (
      layer.kind !== 'rect' &&
      (box.x < width * margin ||
        box.y < height * margin ||
        box.x + box.width > width * (1 - margin) ||
        box.y + box.height > height * (1 - margin))
    )
      warnings.push('第' + (i + 1) + '层靠近边缘')
    layers.push({ position: i + 1, kind: layer.kind, box })
  }
  const master = encode({ width, height, data: canvas.data, channels: 4 })
  const outputs = layout.outputs ?? [{ width, height }]
  const buffers: Uint8Array[] = []
  if (outputs.reduce((n, out) => n + out.width * out.height, 0) > 32000000)
    throw new MediaError('STUDIO_LIMIT')
  for (const out of outputs) {
    const same = width === out.width && height === out.height
    const png = same
      ? master
      : resize(master, out.width, out.height, out.fit ?? 'contain')
    let bytes: Uint8Array = png
    if (out.format === 'jpeg') {
      const im = pixels(png)
      if (im.data.some((v, i) => i % 4 === 3 && v !== 255))
        throw new MediaError('IMAGE_UNSUPPORTED')
      bytes = jpeg.encode(im, 94).data
    }
    if (out.width > width || out.height > height)
      warnings.push('本地放大不提升原生清晰度')
    if (out.fit === 'cover' && width * out.height !== height * out.width)
      warnings.push('中心裁切，请逐份复核安全区')
    await validatePixels(bytes)
    buffers.push(bytes)
  }
  const first = pixels(buffers[0])
  for (const [i, bytes] of buffers.entries()) {
    try {
      const saved = await service.saveDesign(bytes, asset)
      images.push(saved)
      reports.push({
        ...review(i === 0 ? first : pixels(bytes), first, colors),
        position: i + 1,
      })
    } catch (e) {
      if (!images.length) throw e
      warnings.push('第' + (i + 1) + '份保存失败，后续文件未保存')
      break
    }
  }
  return { images, reports, warnings, layers, font: font?.name }
}
