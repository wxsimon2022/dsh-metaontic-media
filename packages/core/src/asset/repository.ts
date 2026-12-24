import type {
  Asset,
  AssetVersion,
  ManifestStorage,
} from '@metaontic/media-contracts'
import { MediaError } from '@metaontic/media-shared'

interface Manifest<T> extends Asset {
  favorite?: boolean
  label?: string
  revision: number
  versions: T[]
}
interface Change<T> {
  type?: Asset['type']
  currentVersionId: string
  updatedAt: string
  favorite?: boolean
  label?: string
  entry?: T
}
function invalid(): never {
  throw new MediaError('IMAGE_INVALID')
}

// 每次提交占用一个修订号。恢复只改变指针，不消耗作品版本号。
export class AssetRepository<T extends AssetVersion> {
  constructor(
    private store: ManifestStorage,
    private type: Asset['type'],
  ) {}
  private async load(id: string) {
    const snapshot = await this.store.read(id)
    let parsed: Manifest<T> | undefined
    if (snapshot)
      try {
        parsed = JSON.parse(snapshot)
      } catch {
        // 快照只是加速读取的副本。只有存在首条提交日志时才允许从头重放。
        if (!(await this.store.read(id, 1))) invalid()
      }
    const state: Manifest<T> = parsed ?? {
      id,
      type: this.type,
      title:
        this.type === 'image'
          ? '图片'
          : this.type === 'video'
            ? '视频'
            : '文章',
      createdAt: '',
      updatedAt: '',
      currentVersionId: '',
      revision: 0,
      versions: [],
    }
    if (
      state.id !== id ||
      state.type !== this.type ||
      !Number.isSafeInteger(state.revision) ||
      state.revision < 0 ||
      !Array.isArray(state.versions)
    )
      invalid()
    // 快照写入前中断或并发快照乱序时，顺序重放已原子提交的日志。
    for (;;) {
      const raw = await this.store.read(id, state.revision + 1)
      if (!raw) break
      const change: Change<T> = JSON.parse(raw)
      if (change.type && change.type !== this.type) invalid()
      if (change.entry) {
        if (
          change.entry.assetId !== id ||
          change.entry.version !== state.versions.length + 1
        )
          invalid()
        state.versions.push(change.entry)
      }
      if (typeof change.favorite === 'boolean') state.favorite = change.favorite
      if (typeof change.label === 'string') state.label = change.label
      state.currentVersionId = change.currentVersionId
      state.updatedAt = change.updatedAt
      state.createdAt ||= change.updatedAt
      state.revision++
    }
    const seen = new Set<string>()
    for (const v of state.versions) {
      if (
        !v.versionId ||
        seen.has(v.versionId) ||
        (seen.size === 0
          ? v.parentVersionId !== null
          : !v.parentVersionId || !seen.has(v.parentVersionId))
      )
        invalid()
      seen.add(v.versionId)
    }
    if (
      state.versions.some((v, i) => v.assetId !== id || v.version !== i + 1) ||
      (state.revision &&
        !state.versions.some((v) => v.versionId === state.currentVersionId))
    )
      invalid()
    return state
  }
  async hasVersion(id: string, versionId: string) {
    return (await this.load(id)).versions.some((v) => v.versionId === versionId)
  }
  async get(id: string) {
    const state = await this.load(id)
    if (!state.revision) invalid()
    return state
  }
  async update(
    id: string,
    target: string,
    entry?: T,
    bookmark?: { favorite: boolean; label?: string },
    sameEntry?: (existing: T, proposed: T) => boolean,
  ): Promise<T | undefined> {
    for (;;) {
      const state = await this.load(id)
      if (entry) {
        const existing = state.versions.find((v) => v.versionId === target)
        if (existing) {
          if (!sameEntry?.(existing, entry)) invalid()
          // 恢复同一已保存版本不能追加日志，也不能把后来选择的当前版本切回。
          return existing
        }
      }
      if (bookmark) {
        if (!state.revision) invalid()
        target = state.currentVersionId
        if (
          !!state.favorite === bookmark.favorite &&
          (bookmark.label === undefined || state.label === bookmark.label)
        )
          return
      }
      const parent = entry ? entry.parentVersionId : target
      if (
        parent
          ? !state.versions.some((v) => v.versionId === parent)
          : state.revision !== 0
      )
        invalid()
      if (entry) entry.version = state.versions.length + 1
      const change: Change<T> = {
        type: this.type,
        currentVersionId: target,
        ...bookmark,
        updatedAt: bookmark ? state.updatedAt : new Date().toISOString(),
        entry,
      }
      if (
        !(await this.store.commit(
          id,
          state.revision + 1,
          JSON.stringify(change),
        ))
      )
        continue
      // 日志已提交。快照失败不能让调用者重试收费创作。
      try {
        let current = await this.get(id)
        for (;;) {
          await this.store.snapshot(id, JSON.stringify(current))
          if (!(await this.store.read(id, current.revision + 1))) break
          current = await this.get(id)
        }
      } catch {
        return entry
      }
      return entry
    }
  }
}
