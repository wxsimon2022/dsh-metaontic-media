export type ImageRatio =
  '1:1' | '4:3' | '3:2' | '16:9' | '3:4' | '2:3' | '9:16' | '2.35:1' | '21:9'
export interface ImageGenerateInput {
  prompt: string
  aspectRatio?: ImageRatio | 'auto'
  resolution?: 'auto' | '1K' | '2K'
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
export type ImageReference =
  { assetId: string } | { localPath: string } | { url: string }
export interface ImageEditInput extends ImageGenerateInput {
  mode?: 'edit' | 'resize' | 'compress'
  maxBytes?: number
  images: ImageReference[]
}
export interface ImageAsset extends GeneratedImage {
  fileSize: number
  id: string
  localPath: string
  rootId: string
  parentId: string | null
  version: number
  createdAt: string
  format: string
  hasAlpha: boolean
  ratio: string
}
export interface GeneratedImage {
  assetId: string
  path: string
  mimeType: string
  width: number
  height: number
  bytes: number
}

export interface ArticleComposeInput {
  markdown: string
  images: Array<{
    slot: string
    assetId: string
    alt: string
  }>
  failedSlots?: string[]
}
export interface ComposedArticleImage {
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
  articleId: string
  markdown: string
  articlePath: string
  htmlPath: string
  images: ComposedArticleImage[]
  failedSlots: string[]
}
export interface ImageGenerateResult {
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
    prompt: string
    size: string
    references?: Array<{ data: Uint8Array; mimeType: string }>
    count: 1
  }): Promise<Uint8Array>
}
