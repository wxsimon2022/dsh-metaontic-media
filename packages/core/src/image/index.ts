import type {
  ImageAsset,
  ImageReference,
  ImageEditInput,
  ImageClient,
  ImageGenerateInput,
  ImageGenerateResult,
  StorageProvider,
} from '@metaontic/media-contracts'
import { MediaError, imageProfile } from '@metaontic/media-shared'

import { imageMetadata } from './metadata.js'

import {
  normalizeInput,
  resolveParameters,
  explicitSize,
  resizeTarget,
} from './parameters.js'
export { sceneRatios, resolveParameters, sizePattern } from './parameters.js'
import { validatePixels, resize, compress } from './resize.js'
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
    return this.create(normalizeInput(input), [])
  }
  async edit(input: ImageEditInput): Promise<ImageGenerateResult> {
    const normalized = normalizeInput(input)
    if (
      !Array.isArray(normalized.images) ||
      !normalized.images.length ||
      normalized.images.length > imageProfile.maxReferences
    )
      throw new MediaError('INVALID_ARGUMENT')
    const {
      images,
      maxBytes,
      size,
      quality,
      fit,
      purpose = 'general',
      aspectRatio,
      mode = maxBytes ? 'compress' : 'edit',
    } = normalized
    if (mode === 'edit') {
      if (maxBytes) throw new MediaError('INVALID_ARGUMENT')
      return this.create(normalized, images)
    }
    if (
      images.some((r) => 'url' in r) ||
      quality ||
      images.length !== 1 ||
      (mode === 'compress'
        ? !maxBytes || fit || size || aspectRatio
        : maxBytes || (!size && !aspectRatio))
    )
      throw new MediaError('INVALID_ARGUMENT')
    explicitSize(normalized)
    const { asset, data } = await this.resolve(images[0])
    if ('assetId' in images[0]) await validatePixels(data)
    const { width, height } =
      mode === 'compress' ? asset : resizeTarget(normalized, asset)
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
      requestedCount: 1,
      generatedCount: 1,
      count: 1,
      outputSize: width + 'x' + height,
      aspectRatio:
        aspectRatio ??
        resolveParameters({ prompt: input.prompt }, output).aspectRatio,
    }
  }
  private async resolve(ref: ImageReference, remaining = 0) {
    if (!ref || Object.keys(ref).length !== 1)
      throw new MediaError('INVALID_ARGUMENT')
    if (ref.url !== undefined) {
      if (!remaining || !this.client?.downloadReference)
        throw new MediaError('IMAGE_UNSUPPORTED')
      const data = await this.client.downloadReference(ref.url, remaining)
      await validatePixels(data)
      return { asset: await this.save(data), data }
    }
    if (ref.assetId !== undefined) {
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
      mediaType: 'image',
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
      fileSize: bytes.length,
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
      const { data, asset } = await this.resolve(ref, 24 * 1024 * 1024 - total)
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
      requestedCount: 1,
      generatedCount: 1,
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
