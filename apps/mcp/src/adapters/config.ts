import type { ConfigProvider, RuntimeConfig } from '@metaontic/media-contracts'
import { normalizeApiKey } from '@metaontic/media-shared'

export function configAdapter(
  env: Readonly<Record<string, string | undefined>> = process.env,
): ConfigProvider {
  const apiKey = () => {
    const value = env.METAONTIC_API_KEY
    try {
      return normalizeApiKey(value)
    } catch {
      // 保留非法值供凭证解析返回 INVALID_CONFIG；不得因错误配置关闭 stdio。
      return value ?? ''
    }
  }
  const isConfigured = () => {
    try {
      return Boolean(normalizeApiKey(env.METAONTIC_API_KEY))
    } catch {
      return false
    }
  }
  return {
    read: (): Readonly<RuntimeConfig> => ({ apiKey: apiKey() }),
    isConfigured,
    summary: () => ({ configured: isConfigured() }),
  }
}
