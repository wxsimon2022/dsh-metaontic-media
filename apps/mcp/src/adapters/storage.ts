import { constants } from 'node:fs'
import { deliveryAdapter, safePreviewOpen } from './delivery.js'
import {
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
  outputDirectory?: string,
  legacyWorkspace?: string,
  deliveryDirectory?: string,
): StorageProvider {
  if (outputDirectory && !isAbsolute(outputDirectory))
    throw new Error('METAONTIC_OUTPUT_DIR must be an absolute path')
  const root = resolve(outputDirectory || join(homedir(), '.metaontic-media'))
  if (legacyWorkspace && !isAbsolute(legacyWorkspace))
    throw Error('METAONTIC_LEGACY_WORKSPACE must be absolute')
  // 显式选择旧工作区时沿用旧索引，避免猜测并合并不同项目。
  const scope = legacyWorkspace ? resolve(legacyWorkspace) : 'mcp:user:v2'
  if (deliveryDirectory && !isAbsolute(deliveryDirectory))
    throw Error('METAONTIC_DELIVERY_DIR must be absolute')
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
  const stage = deliveryDirectory
    ? deliveryAdapter(resolve(deliveryDirectory), 'workspace')
    : outputDirectory
      ? async () => ({ mode: 'unavailable' as const })
      : deliveryAdapter(root, 'default_storage')
  return {
    studioScope: createHash('sha256')
      .update(JSON.stringify([process.getuid?.() ?? homedir(), scope]))
      .digest('hex'),
    stageBundle: (id, data) => stage(id, 'media-kit.zip', data),
    listVideoTaskIds: localVideoTaskIds(root, { join, realpath, readdir }),
    stageVideoDelivery: (id, data) => stage(id, 'video.mp4', data),
    writeOnce: (path, data) => createFile(safePath(path), data),
    readPreview: boundedReader(safePreviewOpen(root), safePath),
    stageDelivery: stage,
    manifests: manifestStorage(
      root,
      createHash('sha256')
        .update(JSON.stringify([process.getuid?.() ?? homedir(), scope]))
        .digest('hex'),
      { join, mkdir, readdir, readFile, writeFile, link, rename, rm, realpath },
    ),
    importImage: imageImporter(root, { join, lstat, open, realpath }),
    readDesignFont: designFont(process.platform, readFile),
    saveImage: imageSaver(images, {
      mkdir,
      writeFile: writeImage,
      join,
    }),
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
