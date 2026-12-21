import { createConfig, toMediaError } from '@metaontic/media-shared'
export function configAdapter(
  env: Readonly<Record<string, string | undefined>> = process.env,
) {
  try {
    return createConfig(() => ({
      apiKey: env.METAONTIC_API_KEY,
    }))
  } catch (error) {
    throw toMediaError(error, 'INVALID_CONFIG')
  }
}
