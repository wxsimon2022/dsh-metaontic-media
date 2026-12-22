import type { ManifestStorage } from '@metaontic/media-contracts'

// 宿主注入文件操作。硬链接独占发布完整日志，进程退出不会留下待解锁的锁文件。
export function manifestStorage(
  root: string,
  scope: string,
  ops: {
    readdir?(path: string): Promise<string[]>
    join(...parts: string[]): string
    mkdir(
      path: string,
      options: { recursive: true; mode: number },
    ): Promise<unknown>
    readFile(path: string, encoding: 'utf8'): Promise<string>
    writeFile(
      path: string,
      data: string,
      options: { flag: 'wx'; mode: number; flush: true },
    ): Promise<void>
    link(from: string, to: string): Promise<void>
    rename(from: string, to: string): Promise<void>
    rm(path: string, options: { force: true }): Promise<void>
    realpath(path: string): Promise<string>
  },
): ManifestStorage {
  function directory(id: string) {
    if (!/^[a-f0-9-]{36}$/.test(id)) throw Error('invalid asset')
    return ops.join(root, 'assets', scope, id)
  }
  const filename = (revision?: number) =>
    revision === undefined ? 'manifest.json' : revision + '.json'
  async function publish(id: string, data: string, revision?: number) {
    const dir = directory(id)
    await ops.mkdir(dir, { recursive: true, mode: 0o700 })
    if (
      (await ops.realpath(dir)) !==
      ops.join(await ops.realpath(root), 'assets', scope, id)
    )
      throw Error('invalid directory')
    const tmp = ops.join(dir, crypto.randomUUID() + '.tmp')
    const path = ops.join(dir, filename(revision))
    try {
      await ops.writeFile(tmp, data, { flag: 'wx', mode: 0o600, flush: true })
      if (revision === undefined) await ops.rename(tmp, path)
      else await ops.link(tmp, path)
      return true
    } catch (error) {
      if (
        revision !== undefined &&
        (error as { code: string }).code === 'EEXIST'
      )
        return false
      throw error
    } finally {
      await ops.rm(tmp, { force: true })
    }
  }
  return {
    async listIds() {
      if (!ops.readdir) throw Error('Listing unavailable')
      const folder = ops.join(root, 'assets', scope)
      try {
        if (
          (await ops.realpath(folder)) !==
          ops.join(await ops.realpath(root), 'assets', scope)
        )
          throw Error('invalid scope')
        return (await ops.readdir(folder)).filter((id) =>
          /^[a-f0-9-]{36}$/.test(id),
        )
      } catch (error) {
        if ((error as { code?: string }).code === 'ENOENT') return []
        throw error
      }
    },
    imagePath: (name) => ops.join(root, 'images', name),
    async read(id, revision) {
      const path = ops.join(directory(id), filename(revision))
      try {
        if (
          (await ops.realpath(path)) !==
          ops.join(
            await ops.realpath(root),
            'assets',
            scope,
            id,
            filename(revision),
          )
        )
          throw Error('invalid manifest')
        return await ops.readFile(path, 'utf8')
      } catch (error) {
        if ((error as { code: string }).code === 'ENOENT') return undefined
        throw error
      }
    },
    commit: (id, revision, data) => publish(id, data, revision),
    async snapshot(id, data) {
      await publish(id, data)
    },
  }
}
