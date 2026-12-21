import type {ModelSelection} from './models.js'
import type { MediaGenerateInput, MediaReference } from './media-types.js'
import type { ImageAsset } from './media-asset.js'
export type { ImageAsset, GeneratedImage } from './media-asset.js'
export type ImageResolution = '1K' | '2K'
export type ImageRatio =
  '1:1' | '4:3' | '3:2' | '16:9' | '3:4' | '2:3' | '9:16' | '2.35:1' | '21:9'
export interface ImageGenerateInput extends MediaGenerateInput<
  ImageRatio,
  ImageResolution
> {
  model?:string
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
  warning?: string
  purpose: NonNullable<ImageGenerateInput['purpose']>
  aspectRatio: ImageRatio
  count: number
}
export interface ImageClient {
  downloadReference?(url: string, limit: number): Promise<Uint8Array>
  generate(request: {
 model?:string
    prompt: string
    size: string
    references?: Array<{ data: Uint8Array; mimeType: string }>
    count: 1
  }): Promise<Uint8Array>
}
