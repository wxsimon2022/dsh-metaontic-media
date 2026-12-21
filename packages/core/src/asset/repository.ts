import type {
  Asset,
  AssetVersion,
  ManifestStorage,
} from '@metaontic/media-contracts'
import { MediaError } from '@metaontic/media-shared'

interface Manifest<T> extends Asset {
  revision: number
  versions: T[]
}
interface Change<T> {
  currentVersionId: string
  updatedAt: string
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
    const state: Manifest<T> = snapshot
      ? JSON.parse(snapshot)
      : {
          id,
          type: this.type,
          title: this.type === 'image' ? '图片' : '文章',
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
      if (change.entry) {
        if (
          change.entry.assetId !== id ||
          change.entry.version !== state.versions.length + 1
        )
          invalid()
        state.versions.push(change.entry)
      }
      state.currentVersionId = change.currentVersionId
      state.updatedAt = change.updatedAt
      state.createdAt ||= change.updatedAt
      state.revision++
    }
    if (
      state.versions.some((v, i) => v.assetId !== id || v.version !== i + 1) ||
      (state.revision &&
        !state.versions.some((v) => v.versionId === state.currentVersionId))
    )
      invalid()
    return state
  }
  async get(id: string) {
    const state = await this.load(id)
    if (!state.revision) invalid()
    return state
  }
  async update(id: string, target: string, entry?: T) {
    for (;;) {
      const state = await this.load(id)
      const parent = entry ? entry.parentVersionId : target
      if (
        parent
          ? !state.versions.some((v) => v.versionId === parent)
          : state.revision !== 0
      )
        invalid()
      if (entry) entry.version = state.versions.length + 1
      const change: Change<T> = {
        currentVersionId: target,
        updatedAt: new Date().toISOString(),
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
        return
      }
      return
    }
  }
}
