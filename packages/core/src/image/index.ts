import {
  resolveImageModel,
  checkImageOperation,
  checkImageSize,
} from './models.js'
import type {
  ImageAsset,
  ImageReference,
  ImageEditInput,
  ImageClient,
  ImageGenerateInput,
  ImageGenerateResult,
  StorageProvider,
  PreferencesProvider,
} from '@metaontic/media-contracts'
import { MediaError, imageProfile, imageLimits } from '@metaontic/media-shared'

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
import { ImageVersions } from '../asset/image-versions.js'
async function digest(data: Uint8Array) {
  return Buffer.from(
    await crypto.subtle.digest('SHA-256', new Uint8Array(data)),
  ).toString('hex')
}
export class ImageService {
  private versions: ImageVersions
  constructor(
    private readonly client: ImageClient | undefined,
    private readonly storage: StorageProvider,
    assets = new Map<string, ImageAsset>(),
    private readonly preferences?: PreferencesProvider,
  ) {
    this.versions = new ImageVersions(storage, assets)
  }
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
      input.model !== undefined ||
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
    const actual = imageMetadata(bytes)
    if (
      actual.width !== width ||
      actual.height !== height ||
      (maxBytes && bytes.length > maxBytes)
    )
      throw new MediaError('IMAGE_INVALID')
    const output = await this.save(bytes, asset, mode)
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
    if (
      !ref ||
      Object.keys(ref).length !==
        ('assetId' in ref && 'versionId' in ref ? 2 : 1)
    )
      throw new MediaError('INVALID_ARGUMENT')
    if (ref.url !== undefined) {
      if (!remaining || !this.client?.downloadReference)
        throw new MediaError('IMAGE_UNSUPPORTED')
      const data = await this.client.downloadReference(ref.url, remaining)
      await validatePixels(data)
      return { asset: await this.save(data, undefined, 'import'), data }
    }
    if (ref.assetId !== undefined) {
      const { asset, sha256 } = await this.versions.select(
        ref.assetId,
        ref.versionId,
      )
      const data = await this.storage.read(asset.path)
      if (
        !data ||
        data.length !== asset.bytes ||
        (await digest(data)) !== sha256 ||
        imageMetadata(data).mimeType !== asset.mimeType
      )
        throw new MediaError('IMAGE_INVALID')
      return { asset, data }
    }
    if (!this.storage.importImage) throw new MediaError('IMAGE_IMPORT_DENIED')
    const data = await this.storage.importImage(ref.localPath)
    await validatePixels(data)
    return { asset: await this.save(data, undefined, 'import'), data }
  }
  async history(assetId: string) {
    const { versions, currentVersionId } = await this.versions.list(assetId)
    return {
      assetId,
      currentVersionId,
      versions: versions.map(
        ({
          version,
          versionId,
          parentVersionId,
          operation,
          createdAt,
          width,
          height,
        }) => ({
          version,
          versionId,
          parentVersionId,
          operation,
          createdAt,
          width,
          height,
          summary:
            {
              generate: '生成',
              import: '导入',
              edit: '编辑',
              resize: '调整尺寸',
              compress: '压缩',
              compose: '排版',
              replace: '替换',
            }[operation] +
            ' ' +
            width +
            '×' +
            height,
        }),
      ),
    }
  }
  async get(assetId: string, versionId?: string) {
    return (await this.resolve({ assetId, versionId })).asset
  }
  async restore(assetId: string, versionId: string) {
    const asset = await this.get(assetId, versionId)
    await this.versions.restore(asset)
    return asset
  }
  async inspect(image: ImageReference) {
    const { asset, data } = await this.resolve(image)
    const meta = imageMetadata(data)
    if (meta.width !== asset.width || meta.height !== asset.height)
      throw new MediaError('IMAGE_INVALID')
    const { versions, currentVersionId } = await this.versions.list(
      asset.assetId,
    )
    const history = versions.map(
      ({ id, parentId, version, createdAt, versionId, parentVersionId }) => ({
        versionId,
        parentVersionId,
        assetId: id,
        parentId,
        version,
        createdAt,
      }),
    )
    return {
      image: asset,
      history,
      currentVersionId,
      latestAssetId: history.at(-1)?.assetId,
    }
  }
  private async save(
    bytes: Uint8Array,
    parent?: ImageAsset,
    operation: ImageAsset['operation'] = parent ? 'edit' : 'generate',
    parameters?: ImageAsset['parameters'],
    sourceId?: string,
  ) {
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
      assetId: parent?.assetId ?? crypto.randomUUID(),
      versionId: assetId,
      parentVersionId: parent?.id ?? null,
      operation,
      id: assetId,
      rootId,
      parentId: parent?.id ?? sourceId ?? null,
      ...(parameters
        ? {
            model: parameters.model,
            modelName: parameters.modelName,
            modelSource: parameters.modelSource,
            parameters: {
              ...parameters,
              outputSize: meta.width + 'x' + meta.height,
            },
          }
        : {}),
      version: 1,
      createdAt: new Date().toISOString(),
      path,
      localPath: path,
      fileSize: bytes.length,
      bytes: bytes.length,
      format: extension,
      ratio: meta.width / div + ':' + meta.height / div,
      ...meta,
    }
    await this.versions.append(asset, await digest(bytes))
    return asset
  }
  private async create(
    input: ImageGenerateInput,
    refs: ImageReference[],
  ): Promise<ImageGenerateResult> {
    const { prompt, fit = 'contain' } = input
    explicitSize(input)
    const { entry, selected } = await resolveImageModel(
      this.preferences,
      input.model,
    )
    checkImageOperation(entry, refs.length)
    if (!this.client) throw new MediaError('CONFIG_MISSING')
    let parent: ImageAsset | undefined,
      total = 0
    const references = []
    for (const ref of refs) {
      const { data, asset } = await this.resolve(
        ref,
        imageLimits.referenceBytes - total,
      )
      total += data.length
      if (total > imageLimits.referenceBytes)
        throw new MediaError('IMAGE_INVALID')
      if ('assetId' in ref) await validatePixels(data)
      parent ??= asset
      references.push({ data, mimeType: asset.mimeType })
    }
    const {
      purpose,
      aspectRatio,
      modelSize: size,
      native,
      output: target,
    } = resolveParameters(input, parent)
    checkImageSize(entry, native, input.quality === 'high' ? '2K' : '1K', size)
    const bytes = await this.client.generate({
      model: selected.model,
      prompt,
      size,
      count: 1,
      ...(parent ? { references } : {}),
    })
    const meta = imageMetadata(bytes)
    if (meta.extension !== 'webp') await validatePixels(bytes)
    const original = meta
    const parameters = {
      ...selected,
      requestedSize: input.size,
      requestedRatio: input.aspectRatio,
      requestedResolution: input.resolution,
      providerSize: size,
      modelSize: meta.width + 'x' + meta.height,
      outputSize: meta.width + 'x' + meta.height,
    }
    const result = {
      ...selected,
      purpose,
      aspectRatio,
      requestedCount: 1,
      generatedCount: 1,
      count: 1,
      images: [] as ImageAsset[],
      modelSize: original.width + 'x' + original.height,
      outputSize: original.width + 'x' + original.height,
    }
    const inherit =
      parent &&
      !input.aspectRatio &&
      !target &&
      parent.width * original.height !== parent.height * original.width
    const { width, height } = target ?? (inherit && parent ? parent : original)
    if (
      (!target && !inherit) ||
      (width === original.width && height === original.height) ||
      (inherit &&
        (width > imageLimits.outputEdge || height > imageLimits.outputEdge))
    )
      result.images = [await this.save(bytes, parent, undefined, parameters)]
    if (
      inherit &&
      (width > imageLimits.outputEdge || height > imageLimits.outputEdge)
    )
      return {
        ...result,
        meetsRequirements: false,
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
          meetsRequirements: false,
          warning:
            '模型返回的实际比例与请求不符，已保留原图。可本地补边或在获准后裁切，请勿自动重提。',
        }
      return result
    }
    const raw = await this.save(
      bytes,
      undefined,
      'generate',
      parameters,
      parent?.id,
    )
    try {
      const resized = resize(bytes, width, height, fit)
      const actual = imageMetadata(resized)
      if (actual.width !== width || actual.height !== height)
        throw new MediaError('IMAGE_INVALID')
      const output = await this.save(resized, parent, undefined, parameters)
      if (output.width !== width || output.height !== height) throw new Error()
      return {
        ...result,
        images: [output],
        original: raw,
        outputSize: output.width + 'x' + output.height,
      }
    } catch (error) {
      const saveFailed =
        error instanceof MediaError && error.code === 'IMAGE_SAVE_FAILED'
      return {
        ...result,
        images: [raw],
        processingStatus: 'partial',
        meetsRequirements: false,
        warning: saveFailed
          ? '目标尺寸文件保存失败，已交付模型原图。请检查存储空间后使用 image_edit 的 resize 模式本地处理，不要重新生图。'
          : '未达到目标尺寸，仅交付模型原图。请勿自动重新生成。',
      }
    }
  }
}
