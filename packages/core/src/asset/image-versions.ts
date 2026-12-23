import type { ImageAsset, StorageProvider } from '@metaontic/media-contracts'
import { MediaError } from '@metaontic/media-shared'
import { AssetRepository } from './repository.js'

const hash = Symbol('digest')
type RecordImage = ImageAsset & { sha256: string }
export class ImageVersions {
  private repository?: AssetRepository<RecordImage>
  constructor(
    private storage: StorageProvider,
    private cache: Map<string, ImageAsset>,
  ) {
    if (storage.manifests)
      this.repository = new AssetRepository(storage.manifests, 'image')
  }
  async append(
    asset: ImageAsset,
    sha256: string,
    recover = false,
  ): Promise<ImageAsset> {
    function matches(existing: RecordImage, proposed: RecordImage) {
      return (
        existing.sha256 === proposed.sha256 &&
        existing.assetId === proposed.assetId &&
        existing.versionId === proposed.versionId &&
        existing.parentVersionId === proposed.parentVersionId &&
        existing.parentId === proposed.parentId &&
        existing.rootId === proposed.rootId &&
        existing.operation === proposed.operation &&
        existing.path === proposed.path &&
        JSON.stringify(existing.parameters) ===
          JSON.stringify(proposed.parameters)
      )
    }
    if (this.repository) {
      const record = { ...asset, sha256 }
      try {
        const committed = await this.repository.update(
          asset.assetId,
          asset.versionId,
          record,
          undefined,
          recover ? matches : undefined,
        )
        if (!committed) throw new Error()
        if (committed !== record) {
          const { sha256: storedDigest, ...existing } = committed
          Object.defineProperty(existing, hash, { value: storedDigest })
          this.cache.set(existing.versionId, existing)
          return existing
        }
      } catch {
        throw new MediaError('IMAGE_SAVE_FAILED')
      }
      asset.version = record.version
    } else {
      const previous = this.cache.get(asset.versionId)
      if (previous) {
        if (
          !recover ||
          !matches(
            { ...previous, sha256: Reflect.get(previous, hash) },
            { ...asset, sha256 },
          )
        )
          throw new MediaError('IMAGE_SAVE_FAILED')
        return previous
      }
      asset.version =
        1 +
        [...this.cache].filter(
          ([key, v]) => v.assetId === asset.assetId && key === v.versionId,
        ).length
    }
    Object.defineProperty(asset, hash, { value: sha256 })
    this.cache.set(asset.versionId, asset)
    this.cache.set(asset.assetId, asset)
    return asset
  }
  async list(id: string) {
    const alias = this.cache.get(id)
    const assetId = alias?.assetId ?? id
    if (this.repository) {
      const m = await this.repository.get(assetId)
      const versions = m.versions.map(({ sha256, ...v }) => {
        if (
          !/^[0-9a-f-]{36}$/.test(v.versionId) ||
          !['png', 'jpg', 'webp'].includes(v.format) ||
          v.id !== v.versionId ||
          v.path !== this.storage.manifests!.imagePath(v.id + '.' + v.format) ||
          v.localPath !== v.path
        )
          throw new MediaError('IMAGE_INVALID')
        Object.defineProperty(v, hash, { value: sha256 })
        return v
      })
      for (const version of versions) this.cache.set(version.versionId, version)
      return { assetId, versions, currentVersionId: m.currentVersionId }
    }
    const current = this.cache.get(assetId)
    if (!current) throw new MediaError('IMAGE_INVALID')
    return {
      assetId,
      currentVersionId: current.versionId,
      versions: [...this.cache]
        .filter(([key, v]) => key === v.versionId && v.assetId === assetId)
        .map(([, v]) => v),
    }
  }
  async select(id: string, versionId?: string) {
    const history = await this.list(id)
    const selected =
      versionId ?? (id === history.assetId ? history.currentVersionId : id)
    const asset = history.versions.find((v) => v.versionId === selected)
    if (!asset || (versionId && id !== history.assetId && id !== versionId))
      throw new MediaError('IMAGE_INVALID')
    return { asset, sha256: Reflect.get(asset, hash) }
  }
  async restore(asset: ImageAsset) {
    if (this.repository)
      await this.repository.update(asset.assetId, asset.versionId)
    this.cache.set(asset.assetId, asset)
  }
}
