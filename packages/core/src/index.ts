import type {
  LegacyContext,
  Result,
  PlatformId,
} from '@metaontic/media-contracts'
import { tryRead } from '@metaontic/media-shared'
import { z } from 'zod'
const configSchema = z.object({ locale: z.string().trim().min(1) })
export interface Health {
  platform: PlatformId
  version: string
  configured: boolean
  logging: boolean
  promptReady: boolean
}
export class HealthCheckService {
  check(context: LegacyContext): Result<Health> {
    const { platform, version, logger } = context
    const configured = tryRead(
      () => configSchema.safeParse(context.config.read()).success,
    )
    if (configured === undefined)
      return {
        success: false,
        error: { code: 'CONFIG_READ', message: '配置读取失败' },
      }
    const logging =
      tryRead(() => {
        if (!logger) return false
        logger.info('健康检查')
        return true
      }) ?? false
    return {
      success: true,
      data: {
        platform,
        version,
        configured,
        logging,
        promptReady: Boolean(context.commonPrompt?.trim()),
      },
    }
  }
}
export { MediaRuntime } from './runtime/media-runtime.js'
export * from './image/index.js'
export * from './article/index.js'
export * from './article/versions.js'

export * from './image/models.js'
export * from './asset/history.js'

export * from './image/tasks.js'

export { imagePreview } from './image/resize.js'

export * from './video/tasks.js'
export * from './studio/index.js'
export { design, designRequest } from './image/design.js'
