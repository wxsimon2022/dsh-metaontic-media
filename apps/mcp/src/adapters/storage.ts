import type { StorageProvider } from '@metaontic/media-contracts'
import { imageSaver } from '@metaontic/media-shared'
import { mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'

export function storageAdapter(): StorageProvider {
  return {
    saveImage: imageSaver(join(homedir(), '.metaontic-media', 'images'), {
      mkdir,
      writeFile,
      join,
    }),
    async read(path) {
      try {
        return await readFile(path)
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
        throw error
      }
    },
    write: (path, data) => writeFile(path, data),
    async exists(path) {
      try {
        await stat(path)
        return true
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false
        throw error
      }
    },
    remove: (path) => rm(path, { force: true }),
  }
}
