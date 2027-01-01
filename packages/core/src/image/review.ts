import type { pixels } from './resize.js'
type Raster = ReturnType<typeof pixels>
const hex = (v: number) => '#' + v.toString(16).padStart(6, '0').toUpperCase()
const byte = (n: number, i: number) => (n >> (8 * i)) & 255
function distance(a: number, b: number) {
  return Math.hypot(...[0, 1, 2].map((i) => byte(a, i) - byte(b, i)))
}
// 归一化网格只用于提示复核，不能推断文字、商标或人物身份。
export function review(image: Raster, first: Raster, colors: string[]) {
  const buckets = new Map<number, number[]>()
  let sum = 0,
    squares = 0,
    visible = 0,
    changed = 0,
    total = 0
  const cols = Math.min(160, image.width),
    rows = Math.min(160, image.height)
  const index = (a: Raster, x: number, y: number) =>
    4 *
    (Math.floor(((y + 0.5) * a.height) / rows) * a.width +
      Math.floor(((x + 0.5) * a.width) / cols))
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < cols; x++) {
      const i = index(image, x, y),
        j = index(first, x, y)
      const [r, g, b, a] = image.data.subarray(i, i + 4)
      const delta =
        [0, 1, 2].reduce(
          (n, c) =>
            n +
            Math.abs(
              image.data[i + c] * a - first.data[j + c] * first.data[j + 3],
            ) /
              255,
          0,
        ) / 3
      if (delta > 32 || Math.abs(a - first.data[j + 3]) > 32) changed++
      total++
      if (a < 128) continue
      const key = (r >> 5) * 64 + (g >> 5) * 8 + (b >> 5)
      const bin = buckets.get(key) ?? [0, 0, 0, 0]
      bin[0] += r
      bin[1] += g
      bin[2] += b
      bin[3]++
      buckets.set(key, bin)
      const l = 0.2126 * r + 0.7152 * g + 0.0722 * b
      sum += l
      squares += l * l
      visible++
    }
  const palette = [...buckets.values()]
    .sort((a, b) => b[3] - a[3])
    .slice(0, 6)
    .map((bin) => ({
      color: hex(
        bin.slice(0, 3).reduce((v, c) => v * 256 + Math.round(c / bin[3]), 0),
      ),
      share: bin[3] / visible,
    }))
  const brand = colors
    .filter((c) => /^#[\da-f]{6}$/i.test(c))
    .map((color) => ({
      color,
      nearDominant: palette.some(
        (p) =>
          distance(
            parseInt(color.slice(1), 16),
            parseInt(p.color.slice(1), 16),
          ) <= 36,
      ),
    }))
  const contrast = visible
    ? Math.sqrt(Math.max(0, squares / visible - (sum / visible) ** 2))
    : 0
  const changedFraction = changed / total
  const flags: string[] = []
  if (!visible) flags.push('无足够可见采样点')
  else if (contrast < 24) flags.push('整体明暗差小，请核对文字与背景')
  if (image.width * first.height !== image.height * first.width)
    flags.push('与首图画幅不同')
  if (changedFraction > 0.25)
    flags.push('较首图变化明显，请复核主体、构图和包装')
  if (brand.length && !brand.some((b) => b.nearDominant))
    flags.push('主色中未检测到近似品牌色')
  return {
    width: image.width,
    height: image.height,
    palette,
    brand,
    contrast,
    changedFraction,
    flags,
  }
}
