import type { DeliveryFile } from '@metaontic/media-contracts'
import { constants } from 'node:fs'
import {
  lstat,
  mkdir,
  open,
  realpath,
  link,
  rm,
  writeFile,
} from 'node:fs/promises'
import { join, relative } from 'node:path'
import { randomUUID } from 'node:crypto'

const limit = 48 * 1024 * 1024
const validName =
  /^(?:image-v[1-9]\d{0,8}\.(?:png|jpg|webp)|article-preview\.html|video\.mp4|media-kit\.zip)$/

// 路径由启动环境确定；工具输入既不能指定源文件，也不能选择目的目录。
export function deliveryAdapter(
  root: string,
  mode: 'default_storage' | 'workspace',
) {
  return async (
    versionId: string,
    filename: string,
    data: Uint8Array,
  ): Promise<DeliveryFile> => {
    if (
      !/^[a-f0-9-]{36}$/i.test(versionId) ||
      !validName.test(filename) ||
      !data.length ||
      data.length > limit
    )
      throw Error('invalid delivery')
    // 输出目录属可信宿主。逐层拒绝符号链接，禁止覆盖已存在的文件。
    await mkdir(root, { recursive: true, mode: 0o700 })
    const base = await realpath(root)
    let directory = base
    for (const part of ['delivery', versionId]) {
      directory = join(directory, part)
      await mkdir(directory, { mode: 0o700 }).catch((error) => {
        if (error.code !== 'EEXIST') throw error
      })
      if (
        !(await lstat(directory)).isDirectory() ||
        (await realpath(directory)) !== directory
      )
        throw Error('invalid delivery directory')
    }
    const target = join(directory, filename)
    const tmp = join(directory, randomUUID() + '.tmp')
    try {
      await writeFile(tmp, data, { flag: 'wx', mode: 0o600, flush: true })
      if ((await realpath(directory)) !== directory)
        throw Error('invalid delivery directory')
      try {
        await link(tmp, target)
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
        // 幂等重交付：同一版本字节相同才复用，绝不覆盖或追随链接。
        if (
          (await realpath(target)) !== target ||
          !(await lstat(target)).isFile()
        )
          throw Error('invalid delivery file')
        const file = await open(
          target,
          constants.O_RDONLY | constants.O_NOFOLLOW,
        )
        try {
          if (
            (await file.stat()).size !== data.length ||
            !Buffer.from(data).equals(await file.readFile())
          )
            throw Error('delivery conflict')
        } finally {
          await file.close()
        }
      }
    } finally {
      await rm(tmp, { force: true })
    }
    return {
      mode,
      relativeFile: ['delivery', versionId, filename].join('/'),
      filename,
      size: data.length,
    }
  }
}

// 读取真实受控图片；不跟随素材目录或文件的符号链接。
export function safePreviewOpen(root: string) {
  return async (path: string) => {
    const actual = await realpath(path)
    const expected = join(await realpath(root), relative(root, path))
    if (actual !== expected || !(await lstat(path)).isFile())
      throw Error('invalid asset file')
    return open(path, constants.O_RDONLY | constants.O_NOFOLLOW)
  }
}
