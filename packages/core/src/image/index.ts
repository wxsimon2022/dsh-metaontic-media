import type {
  ImageAsset,
  ImageReference,
  ImageEditInput,
  ImageClient,
  ImageGenerateInput,
  ImageGenerateResult,
  ImageRatio,
  StorageProvider,
} from '@metaontic/media-contracts'
import { MediaError, imageSizes as sizes } from '@metaontic/media-shared'
import { z } from 'zod/v4'
import { imageMetadata } from './metadata.js'

import {
  sceneRatios,
  resolveParameters,
  explicitSize,
  resizeTarget,
  sizePattern,
} from './parameters.js'
export { sceneRatios, resolveParameters } from './parameters.js'
import { validatePixels, resize, compress } from './resize.js'
export const imageSchema = z.strictObject({
  replace: z
    .strictObject({
      articleId: z.string().uuid(),
      slot: z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/),
      alt: z.string().trim().min(1).max(240).optional(),
    })
    .optional()
    .describe('指定当前实例的文章及插槽，仅替换该图，返回新文章'),
  size: z
    .string()
    .regex(sizePattern)
    .describe(
      '用户指定的最终像素，如 1440×1440、1920*1080 或宽1920高1080，每边至多4096。勿再添加推断比例，不自动升档',
    )
    .optional(),
  quality: z
    .enum(['preview', 'high'])
    .describe('默认 preview；high 可能增加费用，需明确授权')
    .optional(),
  fit: z
    .enum(['contain', 'cover'])
    .describe('精确输出默认等比补透明边，cover 中心裁切需授权')
    .optional(),
  prompt: z
    .string()
    .trim()
    .min(1)
    .max(12_000)
    .describe(
      '将用户自然语言意图和明确的画面文字、风格整合到描述，无需用户编写技术提示词。Required visual description, 1–12000 characters. Describe the subject, setting, action, composition, shot, lighting, color, visual style, and any necessary constraints. Be concrete and visually specific.',
    ),
  aspectRatio: z
    .enum([...Object.keys(sizes), '2.35:1'] as ImageRatio[])
    .optional()
    .describe(
      'Optional image width-to-height ratio. Allowed values: 1:1, 4:3, 3:2, 16:9, 3:4, 2:3, 9:16, or 2.35:1 (local 2350x1000 output). Choose for the intended cover, article illustration, or portrait visual. Defaults to 16:9 for purpose=cover and 1:1 for general. Omit when size or scene already determines the ratio.',
    ),
  count: z
    .literal(1)
    .optional()
    .describe(
      'Number of images to generate. Only 1 is supported and is the default. One authorized output per call. For an explicitly authorized set, plan distinct shots, stop on failure and never retry automatically.',
    ),
  purpose: z
    .enum(Object.keys(sceneRatios) as (keyof typeof sceneRatios)[])
    .optional()
    .describe(
      'Defaults to general. 根据对话选场景，无需用户填写。' +
        Object.entries(sceneRatios)
          .map(([name, ratio]) => name + ' ' + ratio)
          .join('、'),
    ),
})
export const referenceSchema = z.union([
  z.strictObject({
    assetId: z.string().uuid().describe('当前实例明确指定的素材编号，优先使用'),
  }),
  z.strictObject({
    localPath: z
      .string()
      .min(1)
      .max(160)
      .describe(
        '用户授权放入输出根目录 imports 下的 PNG/JPEG 文件名，不接受任意路径或 URL',
      ),
  }),
])
export const inspectSchema = z.strictObject({ image: referenceSchema })
export const editSchema = imageSchema.extend({
  mode: z
    .enum(['edit', 'resize', 'compress'])
    .optional()
    .describe(
      '默认 edit 会上传指定图片并可能收费。仅改比例或尺寸选 resize，传 aspectRatio 或 size。仅压缩选 compress 加 maxBytes。两者单图本地完成，不传 quality，不改画面内容。',
    ),
  maxBytes: z
    .number()
    .int()
    .min(1)
    .max(25165824)
    .optional()
    .describe(
      '仅本地压缩的字节上限。100KB 用 100000。保留像素尺寸，可能转换为 JPEG。',
    ),
  images: z
    .array(referenceSchema)
    .min(1)
    .max(4)
    .describe(
      '按顺序，第一张是编辑底图，其余为已获授权的参考图，在 prompt 中注明用途',
    ),
  aspectRatio: imageSchema.shape.aspectRatio.describe(
    '默认继承底图实际比例。仅当用户明确要求改变比例时填写，与 size 冲突时先询问',
  ),
  prompt: imageSchema.shape.prompt.describe(
    '写明修改区域、必须保持的特征和各图用途，禁止擅自整体重绘',
  ),
})
function gcd(a: number, b: number): number {
  return b ? gcd(b, a % b) : a
}
// 只在当前实例的素材记录中保存摘要，避免文件被替换后误传其他内容。
const digestKey = Symbol('imageDigest')
async function digest(data: Uint8Array) {
  return Buffer.from(
    await crypto.subtle.digest('SHA-256', new Uint8Array(data)),
  ).toString('hex')
}
export class ImageService {
  constructor(
    private readonly client: ImageClient | undefined,
    private readonly storage: StorageProvider,
    private readonly assets = new Map<string, ImageAsset>(),
  ) {}
  async generate(input: ImageGenerateInput) {
    const parsed = imageSchema.safeParse(input)
    if (!parsed.success) throw new MediaError('INVALID_ARGUMENT')
    return this.create(parsed.data, [])
  }
  async edit(input: ImageEditInput): Promise<ImageGenerateResult> {
    const parsed = editSchema.safeParse(input)
    if (!parsed.success) throw new MediaError('INVALID_ARGUMENT')
    const {
      images,
      maxBytes,
      size,
      quality,
      fit,
      purpose = 'general',
      aspectRatio,
      mode = maxBytes ? 'compress' : 'edit',
    } = parsed.data
    if (mode === 'edit') {
      if (maxBytes) throw new MediaError('INVALID_ARGUMENT')
      return this.create(parsed.data, images)
    }
    if (
      quality ||
      images.length !== 1 ||
      (mode === 'compress'
        ? !maxBytes || fit || size || aspectRatio
        : maxBytes || (!size && !aspectRatio))
    )
      throw new MediaError('INVALID_ARGUMENT')
    explicitSize(parsed.data)
    const { asset, data } = await this.resolve(images[0])
    if ('assetId' in images[0]) await validatePixels(data)
    const { width, height } =
      mode === 'compress' ? asset : resizeTarget(parsed.data, asset)
    const bytes =
      mode === 'compress'
        ? compress(data, maxBytes!)
        : resize(data, width, height, fit ?? 'contain')
    await validatePixels(bytes)
    const output = await this.save(bytes, asset)
    if (
      output.width !== width ||
      output.height !== height ||
      (maxBytes && output.bytes > maxBytes)
    )
      throw new MediaError('IMAGE_INVALID')
    return {
      images: [output],
      original: asset,
      purpose,
      count: 1,
      outputSize: width + 'x' + height,
      aspectRatio:
        aspectRatio ??
        resolveParameters({ prompt: input.prompt }, output).aspectRatio,
    }
  }
  private async resolve(ref: ImageReference) {
    if ('assetId' in ref) {
      const asset = this.assets.get(ref.assetId)
      if (!asset) throw new MediaError('IMAGE_INVALID')
      const data = await this.storage.read(asset.path)
      if (
        !data ||
        data.length !== asset.bytes ||
        (await digest(data)) !== Reflect.get(asset, digestKey) ||
        imageMetadata(data).mimeType !== asset.mimeType
      )
        throw new MediaError('IMAGE_INVALID')
      return { asset, data }
    }
    if (!this.storage.importImage) throw new MediaError('IMAGE_IMPORT_DENIED')
    const data = await this.storage.importImage(ref.localPath)
    await validatePixels(data)
    return { asset: await this.save(data), data }
  }
  async inspect(image: ImageReference) {
    const { asset, data } = await this.resolve(image)
    const meta = imageMetadata(data)
    if (meta.width !== asset.width || meta.height !== asset.height)
      throw new MediaError('IMAGE_INVALID')
    const history = [...this.assets.values()]
      .filter((a) => a.rootId === asset.rootId)
      .map(({ id, parentId, version, createdAt }) => ({
        assetId: id,
        parentId,
        version,
        createdAt,
      }))
    return { image: asset, history, latestAssetId: history.at(-1)?.assetId }
  }
  private async save(bytes: Uint8Array, parent?: ImageAsset) {
    const { extension, ...meta } = imageMetadata(bytes)
    const assetId = crypto.randomUUID(),
      filename = assetId + '.' + extension
    let path = filename
    try {
      if (this.storage.saveImage)
        path = await this.storage.saveImage(filename, bytes)
      else await this.storage.write(filename, bytes)
      const actual = await this.storage.read(path)
      if (
        !actual ||
        actual.length !== bytes.length ||
        !actual.every((b, i) => b === bytes[i])
      )
        throw new Error()
      imageMetadata(actual)
    } catch {
      throw new MediaError('IMAGE_SAVE_FAILED')
    }
    const div = gcd(meta.width, meta.height)
    const rootId = parent?.rootId ?? assetId
    const asset: ImageAsset = {
      assetId,
      id: assetId,
      rootId,
      parentId: parent?.id ?? null,
      version: parent
        ? [...this.assets.values()].filter((a) => a.rootId === rootId).length +
          1
        : 1,
      createdAt: new Date().toISOString(),
      path,
      localPath: path,
      bytes: bytes.length,
      format: extension,
      ratio: meta.width / div + ':' + meta.height / div,
      ...meta,
    }
    Object.defineProperty(asset, digestKey, { value: await digest(bytes) })
    this.assets.set(assetId, asset)
    return asset
  }
  private async create(
    input: ImageGenerateInput,
    refs: ImageReference[],
  ): Promise<ImageGenerateResult> {
    const { prompt, fit = 'contain' } = input
    explicitSize(input)
    if (!this.client) throw new MediaError('CONFIG_MISSING')
    let parent: ImageAsset | undefined,
      total = 0
    const references = []
    for (const ref of refs) {
      const { data, asset } = await this.resolve(ref)
      total += data.length
      if (total > 24 * 1024 * 1024) throw new MediaError('IMAGE_INVALID')
      if ('assetId' in ref) await validatePixels(data)
      parent ??= asset
      references.push({ data, mimeType: asset.mimeType })
    }
    const {
      purpose,
      aspectRatio,
      modelSize: size,
      output: target,
    } = resolveParameters(input, parent)
    const bytes = await this.client.generate({
      prompt,
      size,
      count: 1,
      ...(parent ? { references } : {}),
    })
    const meta = imageMetadata(bytes)
    if (meta.extension !== 'webp') await validatePixels(bytes)
    const original = await this.save(bytes, parent)
    const result = {
      purpose,
      aspectRatio,
      count: 1,
      images: [original],
      modelSize: original.width + 'x' + original.height,
      outputSize: original.width + 'x' + original.height,
    }
    const inherit =
      parent &&
      !input.aspectRatio &&
      !target &&
      parent.width * original.height !== parent.height * original.width
    const { width, height } = target ?? (inherit && parent ? parent : original)
    if (inherit && (width > 4096 || height > 4096))
      return {
        ...result,
        warning: '无法在本地尺寸限制内保留底图比例，已保留模型原图。',
      }
    if (width === original.width && height === original.height) {
      const [x, y] = aspectRatio.split(':').map(Number)
      // 渠道 1424×800 与 16:9 有微小舍入差，精确 size 始终逐像素核验。
      if (
        !target &&
        !inherit &&
        (!parent || input.aspectRatio) &&
        Math.abs((width * y) / (height * x) - 1) > 0.01
      )
        return {
          ...result,
          warning:
            '模型返回的实际比例与请求不符，已保留原图。可本地补边或在获准后裁切，请勿自动重提。',
        }
      return result
    }
    try {
      const output = await this.save(
        resize(bytes, width, height, fit),
        original,
      )
      if (output.width !== width || output.height !== height) throw new Error()
      return {
        ...result,
        images: [output],
        original,
        outputSize: output.width + 'x' + output.height,
      }
    } catch {
      return {
        ...result,
        warning: '未达到目标尺寸，仅交付模型原图。请勿自动重新生成。',
      }
    }
  }
}
