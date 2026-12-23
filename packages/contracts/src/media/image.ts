import type { ModelSelection } from './models.js'
import type { MediaGenerateInput, MediaReference } from './media-types.js'
import type { ImageAsset } from './media-asset.js'
export type { ImageAsset, GeneratedImage } from './media-asset.js'
import type { ImageRatio, ImageResolution } from './models.js'
export type { ImageRatio, ImageResolution } from './models.js'
export interface ImageGenerateInput extends MediaGenerateInput<
  ImageRatio,
  ImageResolution
> {
  model?: string
  width?: number
  height?: number
  replace?: { articleId: string; slot: string; alt?: string }
  size?: string
  quality?: 'preview' | 'high'
  fit?: 'contain' | 'cover'
  count?: number
  purpose?:
    | 'cover'
    | 'illustration'
    | 'general'
    | 'wechat_cover'
    | 'wechat_article'
    | 'xiaohongshu_cover'
    | 'xiaohongshu_post'
    | 'short_video'
    | 'landscape_video'
    | 'avatar'
    | 'album_cover'
    | 'product'
    | 'mobile_wallpaper'
    | 'desktop_wallpaper'
    | 'landscape'
    | 'portrait'
}
export type ImageReference = MediaReference
export interface ImageEditInput extends ImageGenerateInput {
  mode?: 'edit' | 'resize' | 'compress'
  maxBytes?: number
  images: ImageReference[]
}
export interface ArticleComposeInput {
  markdown: string
  images: Array<{
    slot: string
    assetId: string
    versionId?: string
    alt: string
  }>
  failedSlots?: string[]
}
export interface ComposedArticleImage {
  fileSize?: number
  versionId?: string
  sectionId?: string
  position?: number
  slot: string
  assetId: string
  purpose: 'cover' | 'illustration'
  alt: string
  relativePath: string
  path: string
  mimeType: string
  width: number
  height: number
}
export interface ArticleComposeResult {
  assetId?: string
  versionId?: string
  version?: number
  parentVersionId?: string | null
  articleId: string
  markdown: string
  articlePath: string
  htmlPath: string
  standaloneHtmlPath?: string
  standaloneHtmlQuality?: 'original' | 'lightweight'
  warning?: string
  images: ComposedArticleImage[]
  failedSlots: string[]
}
export interface ImageGenerateResult extends Partial<ModelSelection> {
  requestedCount: number
  generatedCount: number
  images: ImageAsset[]
  modelSize?: string
  outputSize: string
  article?: ArticleComposeResult
  original?: ImageAsset
  /** false 表示原图已保存，但尺寸或比例不满足请求。 */
  meetsRequirements?: boolean
  processingStatus?: 'partial'
  articleUpdate?: 'updated' | 'needs_confirmation' | 'failed'
  warning?: string
  purpose: NonNullable<ImageGenerateInput['purpose']>
  aspectRatio: ImageRatio
  count: number
}
export interface ImageRequest {
  model?: string
  prompt: string
  size: string
  references?: Array<{ data: Uint8Array; mimeType: string }>
  count: 1
}
// Private provider handle: never returned to the model, and no raw credential is persisted.
export interface ImageTaskHandle {
  id: string
  account: string
}
export type ImageTaskQuery =
  { status: 'running' | 'failed' } | { status: 'succeeded'; bytes: Uint8Array }
export interface ImageClient {
  downloadReference?(url: string, limit: number): Promise<Uint8Array>
  generate(request: ImageRequest): Promise<Uint8Array>
  submit?(request: ImageRequest): Promise<ImageTaskHandle>
  query?(handle: ImageTaskHandle): Promise<ImageTaskQuery>
  verifyTaskAccount?(handle: ImageTaskHandle): Promise<void>
}
