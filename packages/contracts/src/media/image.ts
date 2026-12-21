export type ImageRatio = '1:1' | '4:3' | '3:2' | '16:9' | '3:4' | '2:3' | '9:16'
export interface ImageGenerateInput {
  prompt: string
  aspectRatio?: ImageRatio
  count?: number
  purpose?: 'cover' | 'illustration' | 'general'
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
  images: GeneratedImage[]
  purpose: NonNullable<ImageGenerateInput['purpose']>
  aspectRatio: ImageRatio
  count: number
}
export interface ImageClient {
  generate(request: {
    prompt: string
    size: string
    count: 1
  }): Promise<Uint8Array>
}
