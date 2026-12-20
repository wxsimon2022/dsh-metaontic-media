export const METAONTIC_BASE_URL = 'https://ai.bileego.com/v1'
export const CONNECTION_TIMEOUT_MS = 10000
export const CONNECTION_RETRIES = 0

// 固定候选用于离线展示，模型是否可用仍由服务端决定。
export const mediaModels = {
  model: ['doubao-seedance-2-0-mini-260615', 'doubao-seedance-2-0-fast-260128'],
  imageModel: ['doubao-seedream-5-0-pro-260628', 'doubao-seedream-5-5-261028'],
  textModel: [
    'deepseek v4.1 flash',
    'deepseekv4pro',
    'GLM5.3flash',
    'GLMv5.2',
    'GLM-5.3',
  ],
} as const
