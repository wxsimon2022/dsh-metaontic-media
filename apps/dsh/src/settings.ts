export const settingsPath = '/plugins/dsh-metaontic-media/settings'
export type SettingsAction = 'status' | 'save' | 'test'
export interface SettingsResponse {
  configured: boolean
  message: string
  saved?: boolean
}
