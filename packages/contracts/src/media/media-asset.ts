import type { MediaType } from './media-types.js'

export interface MediaAssetBase<K extends MediaType> {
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
export interface AudioAsset extends MediaAssetBase<'audio'> {
  duration: number
  sampleRate: number
}
export type MediaAsset = ImageAsset | VideoAsset | AudioAsset

export interface ImageAsset extends GeneratedImage, MediaAssetBase<'image'> {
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
