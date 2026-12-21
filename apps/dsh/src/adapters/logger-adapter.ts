import type { ConfigProvider, Logger } from '@metaontic/media-contracts'
import { createLogger } from '@metaontic/media-shared'
export function loggerAdapter(
  logger: Logger,
  config: ConfigProvider,
  protectedStore = false,
) {
  return createLogger(
    (level, message) =>
      logger[level](protectedStore ? '[凭证服务日志已隐藏]' : message),
    config,
  )
}
