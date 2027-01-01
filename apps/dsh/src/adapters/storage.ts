import { constants } from 'node:fs'
import {
  localVideoDelivery,
  localVideoTaskIds,
  boundedReader,
  exclusiveFileWriter,
  checkedFileOpen,
  imageLimits,
} from '@metaontic/media-shared'
import { createHash } from 'node:crypto'
import { link, rename, readdir } from 'node:fs/promises'
import type { StorageProvider } from '@metaontic/media-contracts'
import {
  manifestStorage,
  imageImporter,
  designFont,
  imageSaver,
} from '@metaontic/media-shared'
import {
  lstat,
  open,
  realpath,
  mkdir,
  readFile,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'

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
  const checkedOpen = checkedFileOpen(root, {
    join,
    relative,
    realpath,
    lstat,
    open: (path) => open(path, constants.O_RDONLY | constants.O_NOFOLLOW),
  })
  const readTask = boundedReader(checkedOpen, safePath)
  const createFile = exclusiveFileWriter(root, {
    dirname,
    relative,
    join,
    mkdir,
    realpath,
    writeFile,
    link,
    rm,
  })
  const writeImage = async (path: string, data: Uint8Array) => {
    if (!(await createFile(path, data))) throw Error('image already exists')
  }
  return {
    studioScope: createHash('sha256')
      .update(JSON.stringify([process.getuid?.() ?? homedir(), process.cwd()]))
      .digest('hex'),
    stageBundle: localVideoDelivery(
      (path, data) => createFile(safePath(path), data),
      readTask,
      true,
      'media-kit.zip',
    ),
    listVideoTaskIds: localVideoTaskIds(root, { join, realpath, readdir }),
    stageVideoDelivery: localVideoDelivery(
      (path, data) => createFile(safePath(path), data),
      boundedReader(checkedOpen, safePath),
      root === resolve(join(homedir(), '.metaontic-media')),
    ),
    writeOnce: (path, data) => createFile(safePath(path), data),
    readPreview: boundedReader(checkedOpen, safePath),
    manifests: manifestStorage(
      root,
      createHash('sha256')
        .update(
          JSON.stringify([process.getuid?.() ?? homedir(), process.cwd()]),
        )
        .digest('hex'),
      { join, mkdir, readdir, readFile, writeFile, link, rename, rm, realpath },
    ),
    importImage: imageImporter(root, { join, lstat, open, realpath }),
    readDesignFont: designFont(process.platform, readFile),
    saveImage: imageSaver(images, { mkdir, writeFile: writeImage, join }),
    async read(path) {
      try {
        if (path.startsWith('image-tasks/')) {
          const bytes = await readTask(path, imageLimits.referenceBytes + 32)
          if (!bytes) throw Error('invalid task file')
          return bytes
        }
        return await readFile(safePath(path))
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
        throw error
      }
    },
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
