import type {
  ImageAsset,
  MediaResource,
  StorageProvider,
  ToolResult,
} from '@metaontic/media-contracts'
import { imagePreview } from '@metaontic/media-core'
import { imageLimits, sanitize } from '@metaontic/media-shared'

const publicImage = new Set(
  'model modelName modelSource assetId versionId parentVersionId operation mediaType id rootId parentId version createdAt ratio format hasAlpha fileSize bytes width height mimeType'.split(
    ' ',
  ),
)
const privateKeys =
  /^(?:path|localPath|filePath|absolutePath|storagePath|digest|sha256|headers|api[_-]?key|authorization|token|credentials?|secret)$/i
const filenamePattern = /^[a-zA-Z0-9_-]+\.(png|jpg|webp)$/
function imageMetadata(image: ImageAsset) {
  const filename = image.versionId + '.' + image.format
  const fields = Object.fromEntries(
    Object.entries(image).filter(
      ([k, v]) => publicImage.has(k) && (v === null || typeof v !== 'object'),
    ),
  )
  const resource: MediaResource = {
    assetId: image.assetId,
    versionId: image.versionId,
    type: 'image',
    mimeType: image.mimeType,
    filename,
    size: image.fileSize,
    width: image.width,
    height: image.height,
    createdAt: image.createdAt,
  }
  return { ...fields, ...resource, localPath: 'images/' + filename }
}
function project(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(project)
  if (!value || typeof value !== 'object') return value
  const item = value as Record<string, unknown>
  if (
    item.mediaType === 'image' &&
    item.versionId &&
    filenamePattern.test(item.versionId + '.' + item.format)
  ) {
    return imageMetadata(value as ImageAsset)
  }
  return Object.fromEntries(
    Object.entries(item)
      .filter(([key, v]) => {
        if (privateKeys.test(key)) return false
        if (/path$/i.test(key))
          return (
            typeof v === 'string' &&
            /^(?:articles\/[a-f0-9-]+\/article\.(md|html)|[\w-]+\.(png|jpg|webp))$/.test(
              v,
            )
          )
        return true
      })
      .map(([k, v]) => [
        k,
        k === 'warning' && typeof v === 'string' ? sanitize(v) : project(v),
      ]),
  )
}
export const previewLimits = {
  count: 4,
  bytes: 8 * 1024 * 1024,
  imageBytes: 1024 * 1024,
} as const

export async function presentResult<T>(
  result: ToolResult,
  storage?: StorageProvider,
  preview?: (
    bytes: Uint8Array,
    image: ImageAsset,
    mimeType: string,
  ) => Promise<T>,
) {
  const output = project(result) as ToolResult
  const previews: T[] = []
  if (
    result.success &&
    output.success &&
    result.data &&
    typeof result.data === 'object' &&
    'images' in result.data &&
    Array.isArray(result.data.images)
  ) {
    const images = result.data.images as ImageAsset[]
    let remaining: number = previewLimits.bytes
    const warnings = new Set<string>()
    for (const [i, image] of images.entries()) {
      if (!image.path || !image.mimeType) continue
      if (!storage || !preview) {
        warnings.add('宿主未提供图片预览。')
        break
      }
      if (
        i >= previewLimits.count ||
        !Number.isSafeInteger(image.fileSize) ||
        image.fileSize <= 0 ||
        image.fileSize > imageLimits.referenceBytes ||
        remaining <= 0
      ) {
        warnings.add('部分预览超出数量或大小限制。')
        continue
      }
      try {
        const data = storage.readPreview
          ? await storage.readPreview(image.path, image.fileSize)
          : await storage.read(image.path)
        if (!data || data.length !== image.fileSize) throw Error()
        const budget = Math.min(remaining, previewLimits.imageBytes)
        let display = { bytes: data, mimeType: image.mimeType }
        if (data.length > budget) {
          try {
            display = await imagePreview(data, budget)
          } catch (error) {
            // 现有 WebP 解析仅校验文件头，无法重编码；保留旧预算内的合法预览。
            if (image.mimeType !== 'image/webp' || data.length > remaining)
              throw error
            warnings.add(
              '第' + (i + 1) + '张 WebP 无法缩小预览，已保留原格式。',
            )
          }
        }
        previews.push(await preview(display.bytes, image, display.mimeType))
        remaining -= display.bytes.length
        if (display.bytes !== data)
          warnings.add(
            '第' + (i + 1) + '张已提供轻量预览，成品原始文件和尺寸不变。',
          )
      } catch {
        warnings.add('第' + (i + 1) + '张图片预览不可用。')
      }
    }
    if (warnings.size) {
      const body = output.data as { warning?: string }
      body.warning = [
        body.warning,
        ...warnings,
        '已保留素材标识，可按版本取回。',
      ]
        .filter(Boolean)
        .join(' ')
    }
  }
  return { output, previews }
}
export async function mcpResult(result: ToolResult, storage: StorageProvider) {
  const { output, previews } = await presentResult(
    result,
    storage,
    async (data, _image, mimeType) => ({
      type: 'image' as const,
      data: Buffer.from(data).toString('base64'),
      mimeType,
    }),
  )
  return {
    isError: !output.success,
    structuredContent: { ...output },
    content: [{ type: 'text', text: JSON.stringify(output) }, ...previews] as [
      { type: 'text'; text: string },
      ...typeof previews,
    ],
  }
}
