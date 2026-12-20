import { normalizeApiKey } from '@metaontic/media-shared'
import { testConnection } from '@metaontic/media-sdk'
import type { SettingsAction, SettingsResponse } from '../settings.js'

export const reference = 'METAONTIC_API_KEY'
export interface Credentials {
  describe(
    ref: string,
  ): Promise<{ configured: boolean; source?: string; writable?: boolean }>
  unset?(ref: string): Promise<void>
  resolve(ref: string): Promise<{ value: string } | undefined>
  set(ref: string, value: string): Promise<void>
}

import {
  defaults,
  invalidSettings,
  secretFields,
  type Keys,
  type Preferences,
  type Secret,
} from '../settings.js'
import type { PreferenceUnit } from './preferences.js'
export const refs = {
  apiKey: reference,
  imageApiKey: 'METAONTIC_MEDIA_IMAGE_API_KEY',
  textApiKey: 'METAONTIC_MEDIA_TEXT_API_KEY',
}

export async function settingsAction(
  store: Credentials,
  action: SettingsAction,
  draft?: string,
  unit?: PreferenceUnit,
  input?: { value: Preferences; keys: Keys },
): Promise<SettingsResponse> {
  const info = await Promise.all(
    secretFields.map(async (field) => ({
      field,
      ...(await store.describe(refs[field])),
    })),
  )
  const configured = info[0].configured
  const value = (await unit?.loadAll())?.global ?? defaults
  if (invalidSettings(value)) throw Error('配置无效')
  const writable = info.every((i) => i.writable !== false)
  const secrets = Object.fromEntries(info.map((i) => [i.field, i.configured]))
  const canReset =
    info.some((i) => i.source === 'file' && store.unset) ||
    Object.keys(defaults).some(
      (k) => value[k as keyof Preferences] !== defaults[k as keyof Preferences],
    )
  const status = { value, configured, writable, secrets, canReset, message: '' }
  if (action === 'status') return status
  if (action === 'update') {
    const response = await fetch(
      'https://registry.npmmirror.com/dsh-metaontic-media/latest',
      {
        redirect: 'error',
        credentials: 'omit',
        cache: 'no-store',
        signal: AbortSignal.timeout(8000),
      },
    )
    if (!response.ok) throw Error()
    const { name, version } = await response.json()
    if (
      name !== 'dsh-metaontic-media' ||
      typeof version !== 'string' ||
      !/^\d+\.\d+\.\d+$/.test(version)
    )
      throw Error()
    return { configured, message: '', latest: version }
  }

  if (action === 'test') {
    if (!unit && !input)
      return {
        configured,
        message: await testConnection(
          draft || (await store.resolve(reference))?.value || '',
        ),
      }
    const cache = new Map<string, Promise<{ message: string; ids: string[] }>>()
    const labels = ['视频模型', '图片模型', '文本模型']
    const selected = [value.model, value.imageModel, value.textModel]
    let models: string[] = []
    const checks = await Promise.all(
      secretFields.map(async (field, i) => {
        const key = (
          await store.resolve(refs[value.imageUseVideoKey ? 'apiKey' : field])
        )?.value
        if (!key)
          return { label: labels[i], ok: false, message: '尚未配置 API密钥' }
        if (!cache.has(key)) {
          let ids: string[] = []
          cache.set(
            key,
            testConnection(key, (items) => {
              ids = items
            }).then((message) => ({ message, ids })),
          )
        }
        const { message, ids } = await cache.get(key)!
        if (i === 2)
          models = ids.filter(
            (id) =>
              !/seedance|seedream|image|video|audio|embed|rerank/i.test(id),
          )
        const ok = ids.includes(selected[i])
        return {
          label: labels[i],
          ok,
          message: ok
            ? '鉴权接口响应正常，当前模型已列出。'
            : message.startsWith('连接成功')
              ? '连接成功，未列出当前模型。'
              : message,
        }
      }),
    )
    return { ...status, checks, models }
  }
  if (!writable) throw Error('配置只读')
  const reset = action === 'reset'
  const next = reset ? defaults : (input?.value ?? value)
  const invalid = invalidSettings(next)
  if (invalid) return { ...status, message: invalid }
  const keys: Keys = input?.keys ?? { apiKey: draft }
  const changes = new Map<Secret, string>()
  try {
    for (const { field, source } of info) {
      if (reset) {
        if (source === 'file') changes.set(field, '')
        continue
      }
      if (field !== 'apiKey' && next.imageUseVideoKey) continue
      const key = normalizeApiKey(keys[field])
      if (key) changes.set(field, key)
    }
  } catch {
    return { ...status, message: 'API Key 无效，请检查后重试' }
  }
  if (!input && !reset && !changes.size && !configured)
    return { ...status, message: '请输入 MetaOntic AI API Key' }
  if (reset && changes.size && !store.unset) throw Error('宿主不支持清除凭证')
  // 先校验全部字段，再写入。若后续写入失败，恢复已更改的本地凭证。
  const undo: Array<() => Promise<void>> = []
  try {
    for (const [field, key] of changes) {
      const ref = refs[field]
      const old =
        info.find((i) => i.field === field)?.source === 'file'
          ? (await store.resolve(ref))?.value
          : undefined
      if (key) await store.set(ref, key)
      else await store.unset!(ref)
      undo.unshift(async () => {
        if (old) await store.set(ref, old)
        else if (store.unset) await store.unset(ref)
      })
    }
    if (unit) await unit.setGlobal(next)
  } catch (error) {
    await Promise.all(undo.map((fn) => fn()))
    throw error
  }
  const updated = await settingsAction(store, 'status', undefined, unit)
  return {
    ...updated,
    saved: true,
    message: reset ? '插件已重置。' : '设置已保存，配置重新加载后生效。',
  }
}
