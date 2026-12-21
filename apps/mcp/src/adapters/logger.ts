import type { ConfigProvider, Logger } from '@metaontic/media-contracts'
import { createLogger } from '@metaontic/media-shared'

export function loggerAdapter(config: ConfigProvider): Logger {
  return createLogger(
    (level, message) => {
      process.stderr.write('[' + level + '] ' + message + '\n')
    },
    config,
  )
}
