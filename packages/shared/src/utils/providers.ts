import type {
  ConfigProvider,
  CredentialProvider,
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
  const key = value.trim()
  // 宿主未替换凭证占位符时，三端都不得将其作为真实密钥发送。
  return key === '${METAONTIC_API_KEY}' ? '' : key
}
export function credentialsFrom(config: ConfigProvider): CredentialProvider {
  return {
    async resolve() {
      return normalizeApiKey(config.read().apiKey) || undefined
    },
  }
}
export function createConfig(
  input: RuntimeConfig | (() => RuntimeConfig),
): ConfigProvider {
  const read = () => {
    try {
      return Object.freeze({
        apiKey: normalizeApiKey(
          (typeof input === 'function' ? input() : input).apiKey,
        ),
      })
    } catch {
      throw new MediaError('INVALID_CONFIG')
    }
  }
  read()
  const isConfigured = () => Boolean(read().apiKey)
  return {
    read,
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

// 只接受用户主动放入 imports 的单层文件；不允许引用宿主其他目录。
export function imageImporter(
  root: string,
  ops: {
    join(...parts: string[]): string
    realpath(path: string): Promise<string>
    open(
      path: string,
      flags: string,
    ): Promise<{
      stat(): Promise<{
        isFile(): boolean
        size: number
        nlink: number
        ino: number
        dev: number
      }>
      readFile(): Promise<Uint8Array>
      close(): Promise<void>
    }>
    lstat(
      path: string,
    ): Promise<{ isFile(): boolean; ino: number; dev: number }>
  },
) {
  return async (name: string) => {
    if (!/^[\p{L}\p{N} _-]{1,150}\.(?:jpe?g|png)$/iu.test(name))
      throw new MediaError('IMAGE_IMPORT_DENIED')
    try {
      const folder = ops.join(await ops.realpath(root), 'imports')
      const target = ops.join(folder, name)
      if ((await ops.realpath(target)) !== target) throw new Error()
      const info = await ops.lstat(target)
      if (!info.isFile()) throw new Error()
      const file = await ops.open(target, 'r')
      try {
        const current = await file.stat()
        if (
          !current.isFile() ||
          current.nlink !== 1 ||
          current.ino !== info.ino ||
          current.dev !== info.dev ||
          current.size > 24 * 1024 * 1024 ||
          (await ops.realpath(target)) !== target
        )
          throw new Error()
        return await file.readFile()
      } finally {
        await file.close()
      }
    } catch {
      throw new MediaError('IMAGE_IMPORT_DENIED')
    }
  }
}

// 从同一个打开的文件读取并限制容量，文件被替换或增长时放弃本次预览。
export function boundedReader(
  open: (
    path: string,
    mode: string,
  ) => Promise<{
    stat(): Promise<{ isFile(): boolean; size: number }>
    read(
      bytes: Uint8Array,
      offset: number,
      length: number,
      position: number,
    ): Promise<{ bytesRead: number }>
    close(): Promise<void>
  }>,
  safePath: (name: string) => string,
) {
  return async (path: string, limit: number) => {
    const file = await open(safePath(path), 'r')
    try {
      const info = await file.stat()
      if (!info.isFile() || info.size <= 0 || info.size > limit) return
      const data = new Uint8Array(info.size)
      let offset = 0
      while (offset < data.length) {
        const { bytesRead } = await file.read(
          data,
          offset,
          data.length - offset,
          offset,
        )
        if (!bytesRead) return
        offset += bytesRead
      }
      if ((await file.stat()).size === offset) return data
    } finally {
      await file.close()
    }
  }
}
