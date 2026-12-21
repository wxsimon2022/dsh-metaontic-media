export const METAONTIC_BASE_URL = 'https://ai.bileego.com/v1'
export const CONNECTION_TIMEOUT_MS = 10000
export const CONNECTION_RETRIES = 0

// 兼容现有导入路径，能力数据在契约包维护。
export {
  mediaModels,
  imageSizes,
  imageRatios,
  resolutionQuality,
  imageResolutions,
  imageProfile,
  imageCapabilities,
  defaultModels,
  imageLimits,
  enabledOperations,
} from '@metaontic/media-contracts'
