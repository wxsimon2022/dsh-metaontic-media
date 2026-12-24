import type {
  MediaModelCapabilities,
  ImageRatio,
  ImageResolution,
  ImageModelDefinition,
  VideoModelDefinition,
} from '@metaontic/media-contracts'
const seedream55 = 'doubao-seedream-5-5-261028'
const definitions = [
  {
    id: 'doubao-seedream-5-0-pro-260628',
    displayName: 'Seedream 5.0 Pro',
    aliases: ['5.0 Pro', '5.0', 'Seedream 5.0', '豆包 5.0 Pro', 'Seedream'],
    enabled: true,
  },
  {
    id: seedream55,
    displayName: 'Seedream 5.5',
    aliases: ['5.5', '豆包 5.5', 'Seedream'],
    enabled: true,
  },
] as const
// 固定候选用于离线展示，模型是否可用仍由服务端决定。
export const mediaModels = {
  model: ['doubao-seedance-2-0-mini-260615', 'doubao-seedance-2-0-fast-260128'],
  imageModel: definitions.map((d) => d.id),
  textModel: [
    'deepseek v4.1 flash',
    'deepseekv4pro',
    'GLM5.3flash',
    'GLMv5.2',
    'GLM-5.3',
  ],
} as const

// 渠道仅有七档比例。参考图上限是客户端保守预算，不代表模型最大值。
export const imageSizes = {
  '1:1': ['1024x1024', '2048x2048'],
  '4:3': ['1152x864', '2368x1776'],
  '3:2': ['1248x832', '2496x1664'],
  '16:9': ['1424x800', '2816x1584'],
  '3:4': ['864x1152', '1776x2368'],
  '2:3': ['832x1248', '1664x2496'],
  '9:16': ['800x1424', '1584x2816'],
} as const

export const resolutionQuality = {
  '1K': 'preview',
  '2K': 'high',
} as const satisfies Record<ImageResolution, 'preview' | 'high'>
const nativeResolutions = Object.keys(resolutionQuality) as ImageResolution[]
const nativeRatios = Object.keys(imageSizes) as (keyof typeof imageSizes)[]
export const imageRatios: (ImageRatio | 'auto')[] = [
  ...nativeRatios,
  '2.35:1',
  '21:9',
  'auto',
]
export const imageResolutions = ['auto', ...nativeResolutions] as const
export const defaultModels = {
  image: seedream55,
  video: mediaModels.model[0],
  text: mediaModels.textModel[0],
} as const
// Seedance 2.0 旧插件中已适配的单段请求规格；不等同于当前账户实测。
export const videoProfile = {
  models: mediaModels.model,
  ratios: ['16:9', '9:16', '4:3', '3:4', '1:1'],
  resolutions: ['480p', '720p'],
  minDuration: 4,
  maxDuration: 15,
  prompt: 12000,
  referenceBytes: 12 * 1024 * 1024,
  outputBytes: 48 * 1024 * 1024,
} as const
export const enabledOperations = { videoGeneration: true } as const
export const imageLimits = {
  outputEdge: 4096,
  prompt: 12000,
  referenceBytes: 24 * 1024 * 1024,
} as const
export const imageProfile = {
  maxOutputCount: 1,
  executionMode: 'async',
  operations: ['generate', 'edit'],
  mediaType: 'image',
  inputMediaTypes: ['image'],
  outputMediaTypes: ['image'],
  supportedAspectRatios: nativeRatios,
  supportedResolutions: nativeResolutions,
  maxReferences: 4,
  asyncTasks: true,
} as const satisfies MediaModelCapabilities<
  'image',
  ImageRatio,
  ImageResolution
>
export const imageCapabilities = Object.fromEntries(
  mediaModels.imageModel.map((id) => [
    id,
    {
      ...imageProfile,
      id,
      textToImage: true,
      imageToImage: true,
      multiImage: true,
      maxInputImages: imageProfile.maxReferences,
      maskEdit: null,
      transparentBackground: null,
      supportedSizes: Object.values(imageSizes).flat(),
      evidence: 'adapter-contract',
    },
  ]),
)

export const imageRegistry: readonly ImageModelDefinition[] = definitions.map(
  (d) => ({
    ...d,
    type: 'image',
    operations: imageCapabilities[d.id].operations,
    capabilities: imageCapabilities[d.id],
  }),
)

export const videoRegistry: readonly VideoModelDefinition[] =
  videoProfile.models.map((id, i) => {
    const name = i === 0 ? 'Mini' : 'Fast'
    const operations = ['text-to-video', 'image-to-video']
    return {
      id,
      displayName: 'Seedance 2.0 ' + name,
      aliases: [name, 'Seedance ' + name],
      type: 'video',
      enabled: true,
      operations,
      capabilities: {
        mediaType: 'video',
        inputMediaTypes: ['image'],
        outputMediaTypes: ['video'],
        supportedAspectRatios: videoProfile.ratios,
        supportedResolutions: videoProfile.resolutions,
        maxReferences: 1,
        asyncTasks: true,
        maxOutputCount: 1,
        executionMode: 'async',
        operations,
        textToVideo: true,
        firstFrameToVideo: true,
        minDuration: videoProfile.minDuration,
        maxDuration: videoProfile.maxDuration,
        generateAudio: true,
      },
    }
  })
