import type { ConfigProvider } from '@metaontic/media-contracts'
import { createLogger } from '@metaontic/media-shared'
export function loggerAdapter(config: ConfigProvider) {
  return createLogger(
    (level) => process.stderr.write('[' + level + '] [宿主日志已隐藏]\n'),
    config,
  )
}
