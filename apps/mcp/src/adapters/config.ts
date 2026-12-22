import type { ConfigProvider, RuntimeConfig } from '@metaontic/media-contracts'

export function configAdapter(
  env: Readonly<Record<string, string | undefined>> = process.env,
): ConfigProvider {
  const apiKey = () => {
    const value = env.METAONTIC_API_KEY
    // Connector 未完成变量替换时，禁止把模板作为 Bearer 凭证发出。
    if (typeof value !== 'string' || value.trim() === '${METAONTIC_API_KEY}')
      return ''
    return value
  }
  const isConfigured = () => Boolean(apiKey())
  return {
    read: (): Readonly<RuntimeConfig> => ({ apiKey: apiKey() }),
    isConfigured,
    summary: () => ({ configured: isConfigured() }),
  }
}
