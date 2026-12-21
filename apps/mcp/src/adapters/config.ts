import type { ConfigProvider, RuntimeConfig } from '@metaontic/media-contracts'

export function configAdapter(
  env: Readonly<Record<string, string | undefined>> = process.env,
): ConfigProvider {
  const apiKey = () =>
    typeof env.METAONTIC_API_KEY === 'string' ? env.METAONTIC_API_KEY : ''
  const isConfigured = () => Boolean(apiKey())
  return {
    read: (): Readonly<RuntimeConfig> => ({ apiKey: apiKey() }),
    isConfigured,
    summary: () => ({ configured: isConfigured() }),
  }
}
