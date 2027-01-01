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
  ImageRequest,
  ModelSelection,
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
function resizeNotices(
  source: { width: number; height: number },
  target: { width: number; height: number },
  fit: 'contain' | 'cover',
) {
  const scale = (fit === 'cover' ? Math.max : Math.min)(
    target.width / source.width,
    target.height / source.height,
  )
  const ratioAdjusted =
    source.width * target.height !== source.height * target.width
  return [
    ratioAdjusted
      ? fit === 'cover'
        ? '已按明确授权的中心裁切调整画幅，原图已保留。'
        : '已通过本地等比补透明边调整画幅，原图已保留。'
      : undefined,
    scale > 1
      ? '最终文件包含本地插值放大，不代表模型原生清晰度提升。'
      : undefined,
  ].filter((message): message is string => !!message)
}
import { ImageVersions } from '../asset/image-versions.js'
async function digest(data: Uint8Array) {
  return Buffer.from(
    await crypto.subtle.digest('SHA-256', new Uint8Array(data)),
  ).toString('hex')
}
// The completion plan contains no prompt, reference bytes or authorization data.
export interface SavedImageIdentity {
  assetId: string
  versionId: string
}
export interface CompletionIdentity {
  output: SavedImageIdentity
  raw: SavedImageIdentity
}
export interface ImageCompletion {
  input: Pick<
    ImageGenerateInput,
    'size' | 'aspectRatio' | 'quality' | 'resolution' | 'fit'
  >
  selected: ModelSelection
  purpose: NonNullable<ImageGenerateInput['purpose']>
  aspectRatio: ImageGenerateResult['aspectRatio']
  size: string
  target?: { width: number; height: number }
  parent?: ImageAsset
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
    const notices =
      mode === 'resize' ? resizeNotices(asset, output, fit ?? 'contain') : []
    return {
      ...(notices.length ? { warning: notices.join(' ') } : {}),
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
  private async resolve(ref: ImageReference, remaining = 0, bounded = false) {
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
      const data =
        bounded && this.storage.readPreview
          ? await this.storage.readPreview(
              asset.path,
              Math.min(asset.bytes, imageLimits.referenceBytes),
            )
          : await this.storage.read(asset.path)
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
  async readVersion(assetId: string, versionId: string) {
    return this.resolve({ assetId, versionId }, 0, true)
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
  async saveDesign(bytes: Uint8Array, parent: ImageAsset) {
    await validatePixels(bytes)
    return this.save(bytes, parent, 'edit')
  }
  private async save(
    bytes: Uint8Array,
    parent?: ImageAsset,
    operation: ImageAsset['operation'] = parent ? 'edit' : 'generate',
    parameters?: ImageAsset['parameters'],
    sourceId?: string,
    identity?: SavedImageIdentity,
  ) {
    const { extension, ...meta } = imageMetadata(bytes)
    const assetId = identity?.versionId ?? crypto.randomUUID(),
      filename = assetId + '.' + extension
    let path = filename
    try {
      if (this.storage.saveImage) {
        try {
          path = await this.storage.saveImage(filename, bytes)
        } catch (error) {
          // 原子保存可能在上次中断前已成功。只允许固定版本重用准确文件。
          if (!identity || !this.storage.manifests) throw error
          path = this.storage.manifests.imagePath(filename)
        }
      } else if (identity && this.storage.writeOnce) {
        await this.storage.writeOnce(filename, bytes)
      } else await this.storage.write(filename, bytes)
      const actual =
        identity && this.storage.readPreview
          ? await this.storage.readPreview(path, bytes.length)
          : await this.storage.read(path)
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
      assetId: parent?.assetId ?? identity?.assetId ?? crypto.randomUUID(),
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
    return this.versions.append(asset, await digest(bytes), !!identity)
  }
  private async create(input: ImageGenerateInput, refs: ImageReference[]) {
    const { request, completion } = await this.prepare(input, refs)
    const bytes = await this.client!.generate(request)
    return this.complete(bytes, completion)
  }
  async prepareTask(input: ImageGenerateInput | ImageEditInput) {
    if (input.replace) throw new MediaError('INVALID_ARGUMENT')
    if ('images' in input) {
      if (
        (input.mode && input.mode !== 'edit') ||
        input.maxBytes ||
        !input.images.length ||
        input.images.length > imageProfile.maxReferences
      )
        throw new MediaError('INVALID_ARGUMENT')
    }
    return this.prepare(
      normalizeInput(input),
      'images' in input ? input.images : [],
    )
  }
  private async prepare(
    input: ImageGenerateInput,
    refs: ImageReference[],
  ): Promise<{ request: ImageRequest; completion: ImageCompletion }> {
    const { prompt } = input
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
    return {
      request: {
        model: selected.model,
        prompt,
        size,
        count: 1,
        ...(parent ? { references } : {}),
      },
      completion: {
        input: {
          size: input.size,
          aspectRatio: input.aspectRatio,
          quality: input.quality,
          resolution: input.resolution,
          fit: input.fit,
        },
        selected,
        purpose,
        aspectRatio,
        size,
        target,
        parent,
      },
    }
  }
  async complete(
    bytes: Uint8Array,
    completion: ImageCompletion,
    identity?: CompletionIdentity,
  ): Promise<ImageGenerateResult> {
    const { input, selected, purpose, aspectRatio, size, target, parent } =
      completion
    const fit = input.fit ?? 'contain'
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
    const result: ImageGenerateResult = {
      ...selected,
      purpose,
      aspectRatio,
      requestedCount: 1,
      generatedCount: 1,
      count: 1,
      images: [],
      modelSize: original.width + 'x' + original.height,
      outputSize: original.width + 'x' + original.height,
    }
    // 只有用户明确选择原生档位才核验是否达到该档位。
    // 允许渠道像素取整的微小偏差，本地插值不能弥补模型原始像素不足。
    const [requestedWidth, requestedHeight] = size.split('x').map(Number)
    if (
      input.quality &&
      original.width * original.height < requestedWidth * requestedHeight * 0.99
    ) {
      result.meetsRequirements = false
      result.warning =
        '模型原始像素低于明确请求的原生档位（请求 ' +
        size +
        '，实际 ' +
        result.modelSize +
        '），请勿将本地放大视为原生清晰度。'
    }
    const warning = (...messages: (string | undefined)[]) =>
      [result.warning, ...messages].filter(Boolean).join(' ')

    const inherit =
      parent &&
      !input.aspectRatio &&
      !target &&
      parent.width * original.height !== parent.height * original.width
    const [x, y] = aspectRatio.split(':').map(Number)
    // 渠道原生尺寸存在微小取整差；明确像素仍须精确回读。
    const ratioMismatch =
      !target &&
      !inherit &&
      (!parent || !!input.aspectRatio) &&
      Math.abs((original.width * y) / (original.height * x) - 1) > 0.01
    let dimensions = target ?? (inherit && parent ? parent : original)
    const retainOriginal = async (message: string) => {
      const image = await this.save(
        bytes,
        parent,
        undefined,
        parameters,
        undefined,
        identity?.output,
      )
      return {
        ...result,
        images: [image],
        processingStatus: 'partial' as const,
        meetsRequirements: false,
        warning: warning(message),
      }
    }
    if (
      inherit &&
      (dimensions.width > imageLimits.outputEdge ||
        dimensions.height > imageLimits.outputEdge)
    )
      return retainOriginal(
        '无法在本地尺寸限制内保留底图比例，已保留模型原图，请勿自动重新生成。',
      )
    if (ratioMismatch) {
      try {
        // 已完成一次计费生成。仅使用无计费的本地等比处理校正比例。
        dimensions = resizeTarget({ prompt: '', aspectRatio, fit }, original)
      } catch {
        return retainOriginal(
          '未能在本地尺寸限制内校正比例，已保留模型原图，请勿自动重新生成。',
        )
      }
    }
    const { width, height } = dimensions
    if (width === original.width && height === original.height) {
      result.images = [
        await this.save(
          bytes,
          parent,
          undefined,
          parameters,
          undefined,
          identity?.output,
        ),
      ]
      return result
    }
    // 在任何本地处理之前保存真实模型原图。处理或保存失败仍可取回，不再次计费。
    const raw = await this.save(
      bytes,
      undefined,
      'generate',
      parameters,
      parent?.id,
      identity?.raw,
    )
    try {
      const resized = resize(bytes, width, height, fit)
      const actual = imageMetadata(resized)
      if (actual.width !== width || actual.height !== height)
        throw new MediaError('IMAGE_INVALID')
      const output = await this.save(
        resized,
        parent,
        undefined,
        parameters,
        undefined,
        identity?.output,
      )
      if (output.width !== width || output.height !== height) throw new Error()
      const adjustedWarning = warning(...resizeNotices(original, output, fit))
      return {
        ...result,
        images: [output],
        original: raw,
        outputSize: output.width + 'x' + output.height,
        ...(adjustedWarning ? { warning: adjustedWarning } : {}),
      }
    } catch (error) {
      const saveFailed =
        error instanceof MediaError && error.code === 'IMAGE_SAVE_FAILED'
      if (identity && saveFailed) throw error
      return {
        ...result,
        images: [raw],
        processingStatus: 'partial',
        meetsRequirements: false,
        warning: warning(
          saveFailed
            ? '目标尺寸文件保存失败，已交付模型原图。请检查存储空间后使用 image_edit 的 resize 模式本地处理，不要重新生图。'
            : '未达到目标尺寸，仅交付模型原图。请勿自动重新生成。',
        ),
      }
    }
  }
}
