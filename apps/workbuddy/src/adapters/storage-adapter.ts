import { imageSaver } from '@metaontic/media-shared'
import { mkdir, writeFile as writeImage } from 'node:fs/promises'
import { join } from 'node:path'
import { homedir } from 'node:os'
import type { StorageProvider } from '@metaontic/media-contracts'
import { readFile, writeFile, rm, stat } from 'node:fs/promises'
export function storageAdapter(): StorageProvider {
  async function read(path: string) {
    try {
      return await readFile(path)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
      throw error
    }
  }
  return {
    saveImage: imageSaver(join(homedir(), '.metaontic-media', 'images'), {
      mkdir,
      writeFile: writeImage,
      join,
    }),
    read,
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
