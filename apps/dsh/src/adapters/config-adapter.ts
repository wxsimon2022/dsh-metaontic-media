import type { RuntimeConfig } from '@metaontic/media-contracts'
import { createConfig, toMediaError } from '@metaontic/media-shared'
export function configAdapter(read: () => RuntimeConfig) {
  try {
    return createConfig(read())
  } catch (error) {
    throw toMediaError(error, 'INVALID_CONFIG')
  }
}
