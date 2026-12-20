import type { Preferences } from '../settings.js'

export interface PreferenceUnit {
  loadAll(): Promise<{ global?: Preferences }>
  setGlobal(value: Preferences): Promise<void>
  close(): Promise<void>
}
export interface SettingsStorage {
  backend: {
    get(name: 'json'): {
      kv: {
        open(spec: {
          name: string
          version: number
          tables: string[]
          hasGlobal: true
        }): Promise<PreferenceUnit>
      }
    }
  }
}

// 使用宿主 JSON 后端的全局槽，凭证只交给 credentials 服务。
export function openPreferences(storage: SettingsStorage) {
  return storage.backend.get('json').kv.open({
    name: 'metaontic_media_settings',
    version: 1,
    tables: [],
    hasGlobal: true,
  })
}
