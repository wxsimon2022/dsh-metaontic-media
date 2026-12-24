import type { PreferencesProvider } from '@metaontic/media-contracts'

// 单字段寄存器。每次仅替换自己的文件，最后一次原子提交生效，不与凭证或其他设置共享写入。
export function filePreferences(
  home: string,
  join: (...paths: string[]) => string,
  fs: {
    mkdir(
      path: string,
      options: { recursive: true; mode: number },
    ): Promise<unknown>
    realpath(path: string): Promise<string>
    lstat(path: string): Promise<{ isFile(): boolean; size: number }>
    readFile(path: string, encoding: 'utf8'): Promise<string>
    writeFile(
      path: string,
      content: string,
      options: { flag: 'wx'; mode: number; flush: true },
    ): Promise<void>
    rename(from: string, to: string): Promise<void>
    rm(path: string, options: { force: true }): Promise<void>
  },
): PreferencesProvider {
  const dir = join(home, '.metaontic-media')
  const pathFor = (type: 'image' | 'video') =>
    join(dir, type === 'image' ? 'preferences.json' : 'video-preferences.json')
  async function verify() {
    if (
      (await fs.realpath(dir)) !==
      join(await fs.realpath(home), '.metaontic-media')
    )
      throw Error('偏好目录无效')
  }
  async function read(type: 'image' | 'video') {
    const path = pathFor(type)
    const field = type === 'image' ? 'imageModel' : 'videoModel'
    try {
      await verify()
      const info = await fs.lstat(path)
      if (!info.isFile() || info.size > 4096) throw Error()
      const value = JSON.parse(await fs.readFile(path, 'utf8'))
      if (
        value?.schemaVersion !== 1 ||
        Object.keys(value).some((k) => !['schemaVersion', field].includes(k)) ||
        !(value[field] === null || typeof value[field] === 'string')
      )
        throw Error()
      return value[field] as string | null
    } catch (error) {
      if ((error as { code?: string }).code === 'ENOENT') return null
      throw error
    }
  }
  async function set(type: 'image' | 'video', model: string | null) {
    const path = pathFor(type)
    const field = type === 'image' ? 'imageModel' : 'videoModel'
    await fs.mkdir(dir, { recursive: true, mode: 0o700 })
    await verify()
    const tmp = join(dir, crypto.randomUUID() + '.tmp')
    try {
      await fs.writeFile(
        tmp,
        JSON.stringify({ schemaVersion: 1, [field]: model }),
        { flag: 'wx', mode: 0o600, flush: true },
      )
      await fs.rename(tmp, path)
    } finally {
      await fs.rm(tmp, { force: true })
    }
  }
  return {
    readImageModel: () => read('image'),
    setImageModel: (model) => set('image', model),
    readVideoModel: () => read('video'),
    setVideoModel: (model) => set('video', model),
  }
}
