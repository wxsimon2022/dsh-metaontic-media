import type { ConfigProvider, Logger } from '@metaontic/media-contracts'
import { createLogger } from '@metaontic/media-shared'
export function loggerAdapter(logger: Logger, config: ConfigProvider) {
  return createLogger((level, message) => logger[level](message), config)
}
