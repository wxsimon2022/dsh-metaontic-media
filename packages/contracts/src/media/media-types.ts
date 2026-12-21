export type GeneratedMediaType = 'image' | 'video'
export type ReferenceMediaType = GeneratedMediaType | 'audio'

export interface MediaGenerateInput<
  Ratio extends string,
  Resolution extends string,
> {
  prompt: string
  aspectRatio?: Ratio | 'auto'
  resolution?: Resolution | 'auto'
}

export type MediaReference =
  | { assetId: string; versionId?: string; localPath?: never; url?: never }
  | { localPath: string; assetId?: never; url?: never }
  | { url: string; assetId?: never; localPath?: never }

export interface MediaModelCapabilities<
  K extends GeneratedMediaType,
  Ratio extends string,
  Resolution extends string,
> {
  mediaType: K
  inputMediaTypes: readonly (K extends 'video' ? ReferenceMediaType : 'image')[]
  outputMediaTypes: readonly K[]
  supportedAspectRatios: readonly Ratio[]
  supportedResolutions: readonly Resolution[]
  maxReferences: number
  asyncTasks: boolean
  maxOutputCount: number
  executionMode: 'sync' | 'async'
  operations: readonly string[]
}

export interface AppError {
  code: string
  message: string
}
