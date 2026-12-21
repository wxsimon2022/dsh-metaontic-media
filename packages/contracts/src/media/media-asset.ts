import type { ModelSelection } from './models.js'
import type { AssetVersion } from './asset-version.js'
import type { GeneratedMediaType } from './media-types.js'

export interface MediaAssetBase<K extends GeneratedMediaType> {
  assetId: string
  mediaType: K
  mimeType: string
  fileSize: number
  localPath: string
  createdAt: string
}

export interface VideoAsset extends MediaAssetBase<'video'> {
  width: number
  height: number
  duration: number
  frameRate: number
  hasAudio: boolean
}
export type MediaAsset = ImageAsset | VideoAsset

export interface ImageAsset
  extends
    Partial<ModelSelection>,
    AssetVersion,
    GeneratedImage,
    MediaAssetBase<'image'> {
  parameters?: Partial<ModelSelection> & {
    requestedSize?: string
    requestedRatio?: string
    requestedResolution?: string
    providerSize: string
    modelSize: string
    outputSize: string
  }
  id: string
  rootId: string
  parentId: string | null
  version: number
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

// 面向宿主的资源描述，不含存储根目录与内部读写路径。
export interface MediaResource {
  assetId: string
  versionId: string
  type: GeneratedMediaType
  filename: string
  mimeType: string
  size: number
  createdAt: string
  width: number
  height: number
  duration?: number
}
