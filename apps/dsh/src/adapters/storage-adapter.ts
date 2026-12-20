import type { StorageProvider } from '@metaontic/media-contracts'
export function storageAdapter(host: StorageProvider): StorageProvider {
  return {
    read: (path) => host.read(path),
    write: (path, data) => host.write(path, data),
    exists: (path) => host.exists(path),
    remove: (path) => host.remove(path),
  }
}
