import type { GeneratedMediaType } from './media-types.js'

export interface Asset {
  id: string
  type: GeneratedMediaType | 'article'
  title: string
  currentVersionId: string
  createdAt: string
  updatedAt: string
}
export interface AssetVersion {
  versionId: string
  assetId: string
  version: number
  parentVersionId: string | null
  operation:
    | 'generate'
    | 'import'
    | 'edit'
    | 'resize'
    | 'compress'
    | 'compose'
    | 'replace'
  createdAt: string
}
export interface ManifestStorage {
  listIds?(): Promise<string[]>
  read(id: string, revision?: number): Promise<string | undefined>
  commit(id: string, revision: number, data: string): Promise<boolean>
  snapshot(id: string, data: string): Promise<void>
  imagePath(filename: string): string
}
