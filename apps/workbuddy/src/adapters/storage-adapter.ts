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
