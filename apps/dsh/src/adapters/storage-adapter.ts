import type { StorageProvider } from '@metaontic/media-contracts'
export function storageAdapter(host: StorageProvider): StorageProvider {
  return {
    stageBundle: host.stageBundle?.bind(host),
    studioScope: host.studioScope,
    listVideoTaskIds: host.listVideoTaskIds?.bind(host),
    stageVideoDelivery: host.stageVideoDelivery?.bind(host),
    writeOnce: host.writeOnce?.bind(host),
    readPreview: host.readPreview?.bind(host),
    manifests: host.manifests,
    importImage: host.importImage?.bind(host),
    readDesignFont: host.readDesignFont?.bind(host),
    saveImage: host.saveImage?.bind(host),
    read: (path) => host.read(path),
    write: (path, data) => host.write(path, data),
    exists: (path) => host.exists(path),
    remove: (path) => host.remove(path),
  }
}

// 未注入持久化服务时，缓存仅限当前插件实例。
export function memoryStorage(): StorageProvider {
  const files = new Map<string, Uint8Array>()
  return {
    async listVideoTaskIds() {
      return [
        ...new Set(
          [...files.keys()]
            .filter(
              (p) =>
                p.startsWith('video-tasks/') && p.endsWith('/started.json'),
            )
            .map((p) => p.split('/')[1]),
        ),
      ]
    },
    async writeOnce(p, v) {
      if (files.has(p)) return false
      files.set(p, v.slice())
      return true
    },
    async read(p) {
      return files.get(p)?.slice()
    },
    async write(p, v) {
      files.set(p, v.slice())
    },
    async exists(p) {
      return files.has(p)
    },
    async remove(p) {
      files.delete(p)
    },
  }
}
