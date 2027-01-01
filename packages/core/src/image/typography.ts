import { pixels } from './resize.js'
import { Resvg, initWasm } from '@resvg/resvg-wasm'
import wasm from '@resvg/resvg-wasm/index_bg.wasm'
import { MediaError } from '@metaontic/media-shared'
import type { Layout } from './design-schema.js'
let ready: Promise<void> | undefined
const escapeText = (s: string) =>
  s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
// 仅拼装白名单几何与纯文本，不接收用户 SVG、外链、CSS 或字体路径。
export async function draw(
  layer: Exclude<Layout['layers'][number], { kind: 'image' }>,
  width: number,
  height: number,
  font?: { bytes: Uint8Array; name: string },
) {
  await (ready ??= initWasm(wasm))
  const fill = layer.gradientEnd ? 'url(#g)' : layer.color
  const defs = layer.gradientEnd
    ? '<defs><linearGradient id="g"><stop stop-color="' +
      layer.color +
      '"/><stop offset="1" stop-color="' +
      layer.gradientEnd +
      '"/></linearGradient></defs>'
    : ''
  const { x, y } = layer
  let body = ''
  if (layer.kind === 'rect')
    body = `<rect x="${x}" y="${y}" width="${layer.width}" height="${layer.height}" fill="${fill}"/>`
  else {
    if (!font) throw new MediaError('IMAGE_UNSUPPORTED')
    const stroke = layer.stroke
      ? `stroke="${layer.stroke.color}" stroke-width="${layer.stroke.width}" stroke-linejoin="round"`
      : ''
    const shadow = layer.shadow
    body = layer.text
      .split('\n')
      .map((s, i) => {
        const line = y + i * (layer.lineHeight ?? Math.ceil(layer.size * 1.25))
        const text = (left: number, top: number, color: string, style = '') =>
          `<text xml:space="preserve" x="${left}" y="${top}" font-family="${escapeText(font.name).replaceAll('"', '&quot;')}" font-size="${layer.size}" letter-spacing="${layer.spacing ?? 0}" fill="${color}" ${style}>${escapeText(s)}</text>`
        return (
          (shadow ? text(x + shadow.dx, line + shadow.dy, shadow.color) : '') +
          text(x, line, fill, stroke)
        )
      })
      .join('')
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${defs}${body}</svg>`
  const renderer = new Resvg(
    svg,
    font && layer.kind === 'text'
      ? { font: { fontBuffers: [font.bytes], defaultFontFamily: font.name } }
      : {},
  )
  try {
    const bounds = renderer.getBBox()
    if (!bounds) throw new MediaError('IMAGE_UNSUPPORTED')
    const box = {
      x: bounds.x,
      y: bounds.y,
      width: bounds.width,
      height: bounds.height,
    }
    bounds.free()
    const result = renderer.render()
    try {
      return { data: pixels(result.asPng()).data, box }
    } finally {
      result.free()
    }
  } finally {
    renderer.free()
  }
}
