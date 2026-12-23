// 由宿主注入 Node 文件操作；完整文件先落盘，再以硬链接独占发布。
// 中途进程退出只会留下不可见临时文件，不会出现半写入的任务或素材记录。
export function exclusiveFileWriter(
  root: string,
  ops: {
    dirname(path: string): string
    relative(from: string, to: string): string
    join(...parts: string[]): string
    mkdir(
      path: string,
      options: { recursive: true; mode: number },
    ): Promise<unknown>
    realpath(path: string): Promise<string>
    writeFile(
      path: string,
      data: Uint8Array,
      options: { flag: 'wx'; mode: number; flush: true },
    ): Promise<void>
    link(from: string, to: string): Promise<void>
    rm(path: string, options: { force: true }): Promise<void>
  },
) {
  return async (target: string, data: Uint8Array) => {
    const directory = ops.dirname(target)
    await ops.mkdir(directory, { recursive: true, mode: 0o700 })
    if (
      (await ops.realpath(directory)) !==
      ops.join(await ops.realpath(root), ops.relative(root, directory))
    )
      throw Error('invalid file directory')
    const tmp = ops.join(directory, crypto.randomUUID() + '.tmp')
    try {
      await ops.writeFile(tmp, data, { flag: 'wx', mode: 0o600, flush: true })
      if (
        (await ops.realpath(directory)) !==
        ops.join(await ops.realpath(root), ops.relative(root, directory))
      )
        throw Error('invalid file directory')
      await ops.link(tmp, target)
      return true
    } catch (error) {
      if ((error as { code?: string }).code === 'EEXIST') return false
      throw error
    } finally {
      await ops.rm(tmp, { force: true })
    }
  }
}

// 任务记录只从实际存储目录读取，拒绝被替换为符号链接的日志及超限文件。
export function checkedFileOpen(
  root: string,
  ops: {
    join(...parts: string[]): string
    relative(from: string, to: string): string
    realpath(path: string): Promise<string>
    lstat(path: string): Promise<{ isFile(): boolean }>
    open(
      path: string,
    ): ReturnType<Parameters<typeof import('./providers.js').boundedReader>[0]>
  },
) {
  return async (path: string) => {
    if (
      (await ops.realpath(path)) !==
        ops.join(await ops.realpath(root), ops.relative(root, path)) ||
      !(await ops.lstat(path)).isFile()
    )
      throw Error('invalid storage file')
    return ops.open(path)
  }
}
