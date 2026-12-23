import { deliveryAdapter, safePreviewOpen } from './delivery.js'
import { boundedReader } from '@metaontic/media-shared'
import { createHash } from 'node:crypto'
import { link, rename, readdir } from 'node:fs/promises'
import type { StorageProvider } from '@metaontic/media-contracts'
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
  return {
    readPreview: boundedReader(safePreviewOpen(root), safePath),
    stageDelivery: deliveryDirectory
      ? deliveryAdapter(resolve(deliveryDirectory), 'workspace')
      : outputDirectory
        ? async () => ({ mode: 'unavailable' })
        : deliveryAdapter(root, 'default_storage'),
    manifests: manifestStorage(
      root,
      createHash('sha256')
        .update(JSON.stringify([process.getuid?.() ?? homedir(), scope]))
        .digest('hex'),
      { join, mkdir, readdir, readFile, writeFile, link, rename, rm, realpath },
    ),
    importImage: imageImporter(root, { join, lstat, open, realpath }),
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
