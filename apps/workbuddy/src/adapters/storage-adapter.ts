import { boundedReader } from '@metaontic/media-shared'
import { createHash } from 'node:crypto'
import { link, rename } from 'node:fs/promises'
import {
  manifestStorage,
  imageImporter,
  imageSaver,
} from '@metaontic/media-shared'
import {
  lstat,
  open,
  realpath,
  mkdir,
  writeFile as writeImage,
} from 'node:fs/promises'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { homedir } from 'node:os'
import type { StorageProvider } from '@metaontic/media-contracts'
import { readFile, writeFile, rm, stat } from 'node:fs/promises'
export function storageAdapter(
  rootDir = join(homedir(), '.metaontic-media'),
): StorageProvider {
  const root = resolve(rootDir)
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
  async function read(path: string) {
    try {
      return await readFile(safePath(path))
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
      throw error
    }
  }
  return {
    readPreview: boundedReader(open, safePath),
    manifests: manifestStorage(
      root,
      createHash('sha256')
        .update(
          JSON.stringify([process.getuid?.() ?? homedir(), process.cwd()]),
        )
        .digest('hex'),
      { join, mkdir, readFile, writeFile, link, rename, rm, realpath },
    ),
    importImage: imageImporter(root, { join, lstat, open, realpath }),
    saveImage: imageSaver(images, {
      mkdir,
      writeFile: writeImage,
      join,
    }),
    read,
    async write(path, data) {
      const target = safePath(path)
      await mkdir(dirname(target), { recursive: true, mode: 0o700 })
      await writeFile(target, data, {
        flag: path.startsWith('articles/') ? 'wx' : 'w',
        mode: 0o600,
      })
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
