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

// 由 Node 宿主注入文件操作，公共层只负责文件命名约束与落盘策略。
export function imageSaver(
  directory: string,
  ops: {
    mkdir(
      path: string,
      options: { recursive: true; mode: number },
    ): Promise<unknown>
    writeFile(
      path: string,
      data: Uint8Array,
      options: { flag: 'wx'; mode: number },
    ): Promise<void>
    join(...parts: string[]): string
  },
) {
  return async (filename: string, bytes: Uint8Array) => {
    if (!/^[a-f0-9-]+\.(jpg|png|webp)$/.test(filename))
      throw new MediaError('IMAGE_INVALID')
    await ops.mkdir(directory, { recursive: true, mode: 0o700 })
    const path = ops.join(directory, filename)
    await ops.writeFile(path, bytes, { flag: 'wx', mode: 0o600 })
    return path
  }
}
