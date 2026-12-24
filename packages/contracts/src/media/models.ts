import type { MediaModelCapabilities } from './media-types.js'
export type ImageResolution = '1K' | '2K'
export type ImageRatio =
  '1:1' | '4:3' | '3:2' | '16:9' | '3:4' | '2:3' | '9:16' | '2.35:1' | '21:9'

export interface ImageModelDefinition {
  id: string
  displayName: string
  aliases: readonly string[]
  type: 'image'
  enabled: boolean
  operations: readonly string[]
  capabilities: MediaModelCapabilities<'image', ImageRatio, ImageResolution> & {
    textToImage: boolean
    imageToImage: boolean
    multiImage: boolean
    supportedSizes: readonly string[]
  }
}
export interface VideoModelDefinition {
  id: string
  displayName: string
  aliases: readonly string[]
  type: 'video'
  enabled: boolean
  operations: readonly string[]
  capabilities: MediaModelCapabilities<
    'video',
    import('./video.js').VideoRatio,
    import('./video.js').VideoResolution
  > & {
    textToVideo: boolean
    firstFrameToVideo: boolean
    minDuration: number
    maxDuration: number
    generateAudio: boolean
  }
}
export interface PreferencesProvider {
  readImageModel(): Promise<string | null>
  setImageModel(model: string | null): Promise<void>
  readVideoModel?(): Promise<string | null>
  setVideoModel?(model: string | null): Promise<void>
}
export interface ModelSelection {
  model: string
  modelName: string
  modelSource: 'explicit' | 'user' | 'system'
}
