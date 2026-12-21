import type { StorageProvider } from '@metaontic/media-contracts'
import { imageSaver } from '@metaontic/media-shared'
import { mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'

export function storageAdapter(outputDirectory?: string): StorageProvider {
  if (outputDirectory && !isAbsolute(outputDirectory))
    throw new Error('METAONTIC_OUTPUT_DIR must be an absolute path')
  const root = resolve(
    outputDirectory || join(homedir(), '.metaontic-media'),
  )
  const images = join(root, 'images')
  const safePath = (path: string) => {
    if (isAbsolute(path)) {
      const target = resolve(path)
      if (!target.startsWith(images + sep))
        throw new Error('invalid asset path')
      return target
    }
    const target = resolve(root, path)
    const rel = relative(root, target)
    if (!rel || rel.startsWith('..') || isAbsolute(rel))
      throw new Error('invalid storage path')
    return target
  }
  return {
    saveImage: imageSaver(images, {
      mkdir,
      writeFile,
      join,
    }),
    async read(path) {
      try {
        return await readFile(safePath(path))
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
        throw error
      }
    },
    async write(path, data) {
      const target = safePath(path)
      await mkdir(dirname(target), { recursive: true, mode: 0o700 })
      await writeFile(target, data, { flag: 'wx', mode: 0o600 })
    },
    async exists(path) {
      try {
        await stat(safePath(path))
        return true
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false
        throw error
      }
    },
    remove: (path) => rm(safePath(path), { force: true }),
  }
}
