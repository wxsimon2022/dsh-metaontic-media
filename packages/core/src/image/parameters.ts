import type { ImageGenerateInput, ImageRatio } from '@metaontic/media-contracts'
import {
  MediaError,
  imageLimits,
  imageProfile,
  imageSizes,
  imageRatios,
  imageResolutions,
  resolutionQuality,
} from '@metaontic/media-shared'

// 场景由宿主从对话判断，公共层不在自由文本中搜索关键词。
export const sceneRatios = {
  cover: '16:9',
  illustration: '1:1',
  general: '1:1',
  wechat_cover: '2.35:1',
  wechat_article: '16:9',
  xiaohongshu_cover: '3:4',
  xiaohongshu_post: '3:4',
  short_video: '9:16',
  landscape_video: '16:9',
  avatar: '1:1',
  album_cover: '1:1',
  product: '1:1',
  mobile_wallpaper: '9:16',
  desktop_wallpaper: '16:9',
  landscape: '16:9',
  portrait: '3:4',
} as const satisfies Record<
  NonNullable<ImageGenerateInput['purpose']>,
  ImageRatio
>

export const sizePattern =
  /^(?:[1-9]\d{0,3}\s*[xX×*]\s*[1-9]\d{0,3}|宽\s*[1-9]\d{0,3}\s*高\s*[1-9]\d{0,3})$/
type Dimensions = { width: number; height: number }
function units(ratio: ImageRatio) {
  if (ratio === '21:9') return [7, 3]
  if (ratio === '2.35:1') return [47, 20]
  return ratio.split(':').map(Number)
}
function nearest(value: number) {
  const distance = (r: ImageRatio) => {
    const [w, h] = units(r)
    return Math.abs(Math.log(w / h / value))
  }
  return imageRatios
    .filter((ratio): ratio is ImageRatio => ratio !== 'auto')
    .reduce((a, b) => (distance(a) < distance(b) ? a : b))
}
// 在业务边界消解 auto 和兼容字段。不得把 auto 或最终文件宽高直接交给渠道。
export function normalizeInput<T extends ImageGenerateInput>(input: T) {
  const { width, height, resolution = 'auto', aspectRatio, quality } = input
  if (
    !input.prompt?.trim() ||
    input.prompt.trim().length > imageLimits.prompt ||
    (input.count !== undefined && input.count !== imageProfile.maxOutputCount)
  )
    throw new MediaError('INVALID_ARGUMENT')
  if (
    !imageResolutions.includes(resolution) ||
    (quality !== undefined && !['preview', 'high'].includes(quality))
  )
    throw new MediaError('INVALID_ARGUMENT')
  if (aspectRatio !== undefined && !imageRatios.includes(aspectRatio))
    throw new MediaError('INVALID_ARGUMENT')
  const tier = resolution === 'auto' ? quality : resolutionQuality[resolution]
  if (quality && quality !== tier) throw new MediaError('INVALID_ARGUMENT')
  const ratio = aspectRatio === 'auto' ? undefined : aspectRatio
  let size = input.size
  if (width !== undefined || height !== undefined) {
    if (
      !width ||
      !height ||
      ![width, height].every(
        (n) => Number.isInteger(n) && n > 0 && n <= imageLimits.outputEdge,
      )
    )
      throw new MediaError('INVALID_ARGUMENT')
    if (size !== undefined) {
      const legacy = explicitSize({ prompt: input.prompt, size })
      if (legacy?.width !== width || legacy.height !== height)
        throw new MediaError('INVALID_ARGUMENT')
    }
    if (ratio) {
      const [x, y] = units(ratio)
      if (width * y !== height * x) throw new MediaError('INVALID_ARGUMENT')
    }
    size = width + 'x' + height
  }
  return {
    ...input,
    prompt: input.prompt.trim(),
    size,
    aspectRatio: ratio,
    quality: tier,
  }
}
export function explicitSize(input: ImageGenerateInput) {
  if (!input.size) return
  if (!sizePattern.test(input.size)) throw new MediaError('INVALID_ARGUMENT')
  const [width, height] = input.size.match(/\d+/g)!.map(Number)
  if (width > imageLimits.outputEdge || height > imageLimits.outputEdge)
    throw new MediaError('IMAGE_SIZE_LIMIT')
  if (input.aspectRatio && input.aspectRatio !== 'auto') {
    const [x, y] = units(input.aspectRatio)
    if (width * y !== height * x) throw new MediaError('IMAGE_SIZE_CONFLICT')
  }
  return { width, height }
}

// 本轮明确参数与明确沿用的历史参数由调用方按优先级合并。仅在两者缺失时继承底图。
export function resolveParameters(
  raw: ImageGenerateInput,
  source?: Dimensions,
) {
  const input = normalizeInput(raw)
  const target = explicitSize(input)
  const basis = target ?? source
  const purpose = input.purpose ?? 'general'
  const aspectRatio =
    input.aspectRatio ??
    (basis ? nearest(basis.width / basis.height) : sceneRatios[purpose])
  const native =
    aspectRatio === '2.35:1' || aspectRatio === '21:9' ? '16:9' : aspectRatio
  const modelSize = imageSizes[native][input.quality === 'high' ? 1 : 0]
  // 明确像素优先；从底图推断的宽幅沿用底图实际比例，不能套固定封面尺寸。
  const wideOutput =
    !basis || input.aspectRatio
      ? aspectRatio === '2.35:1'
        ? { width: 2350, height: 1000 }
        : aspectRatio === '21:9'
          ? { width: 2520, height: 1080 }
          : undefined
      : undefined
  const output = target ?? wideOutput
  if (input.fit && !output && !input.aspectRatio)
    throw new MediaError('INVALID_ARGUMENT')
  return { purpose, aspectRatio, native, modelSize, output }
}

export function resizeTarget(input: ImageGenerateInput, source: Dimensions) {
  const target = explicitSize(input)
  if (target) return target
  if (!input.aspectRatio || input.aspectRatio === 'auto')
    throw new MediaError('INVALID_ARGUMENT')
  const [w, h] = units(input.aspectRatio)
  const factor =
    input.fit === 'cover'
      ? Math.floor(Math.min(source.width / w, source.height / h))
      : Math.ceil(Math.max(source.width / w, source.height / h))
  // 比例调整没有明确像素要求时，允许在安全边长内等比缩小画布，避免大图补边无故失败。
  const bounded = Math.min(
    factor,
    Math.floor(imageLimits.outputEdge / Math.max(w, h)),
  )
  if (bounded < 1) throw new MediaError('IMAGE_SIZE_LIMIT')
  return { width: w * bounded, height: h * bounded }
}
