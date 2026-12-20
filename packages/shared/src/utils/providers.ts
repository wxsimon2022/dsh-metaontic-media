import type {
  ConfigProvider,
  Logger,
  RuntimeConfig,
} from '@metaontic/media-contracts'
import { MediaError, sanitize } from '../errors/media-error.js'
export function normalizeApiKey(value?: string) {
  if (value === undefined) return ''
  if (
    typeof value !== 'string' ||
    /[\r\n]/.test(value) ||
    /[^!-~]/.test(value.trim())
  )
    throw new MediaError('INVALID_CONFIG')
  return value.trim()
}
export function createConfig(input: RuntimeConfig): ConfigProvider {
  const config = Object.freeze({ apiKey: normalizeApiKey(input.apiKey) })
  const isConfigured = () => Boolean(config.apiKey)
  return {
    read: () => config,
    isConfigured,
    summary: () => ({ configured: isConfigured() }),
  }
}
export function createLogger(
  write: (level: keyof Logger, message: string) => void,
  config: ConfigProvider,
): Logger {
  const log = (level: keyof Logger) => (message: string) =>
    write(level, sanitize(message, config.read().apiKey))
  return {
    debug: log('debug'),
    info: log('info'),
    warn: log('warn'),
    error: log('error'),
  }
}
