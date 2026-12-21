export type MediaType = 'image' | 'video' | 'audio'

export interface MediaGenerateInput<
  Ratio extends string,
  Resolution extends string,
> {
  prompt: string
  aspectRatio?: Ratio | 'auto'
  resolution?: Resolution | 'auto'
}

export type MediaReference =
  | { assetId: string; localPath?: never; url?: never }
  | { localPath: string; assetId?: never; url?: never }
  | { url: string; assetId?: never; localPath?: never }

export interface MediaModelCapabilities<
  K extends MediaType,
  Ratio extends string,
  Resolution extends string,
> {
  mediaType: K
  inputMediaTypes: readonly MediaType[]
  outputMediaTypes: readonly K[]
  supportedAspectRatios: readonly Ratio[]
  supportedResolutions: readonly Resolution[]
  maxReferences: number
  asyncTasks: boolean
}

export interface AppError {
  code: string
  message: string
}
