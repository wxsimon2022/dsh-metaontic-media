import { normalizeApiKey } from '@metaontic/media-shared'
import { testConnection } from '@metaontic/media-sdk'
import type { SettingsAction, SettingsResponse } from '../settings.js'

export const reference = 'METAONTIC_API_KEY'
export interface Credentials {
  describe(ref: string): Promise<{ configured: boolean }>
  resolve(ref: string): Promise<{ value: string } | undefined>
  set(ref: string, value: string): Promise<void>
}

export async function settingsAction(
  store: Credentials,
  action: SettingsAction,
  draft?: string,
): Promise<SettingsResponse> {
  const { configured } = await store.describe(reference)
  if (action === 'status')
    return {
      configured,
      message: configured ? '已保存密钥，留空保留原设置。' : '',
    }
  let key: string
  try {
    key = normalizeApiKey(draft)
  } catch {
    return { configured, message: 'API Key 无效，请检查后重试' }
  }
  if (!key && !configured)
    return { configured, message: '请输入 MetaOntic AI API Key' }
  if (action === 'save') {
    if (key) await store.set(reference, key)
    return {
      configured: true,
      saved: true,
      message: key ? '设置已保存。' : '已保留原有密钥。',
    }
  }
  const value = key || (await store.resolve(reference))?.value
  return { configured, message: await testConnection(value ?? '') }
}
