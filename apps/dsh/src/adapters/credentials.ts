import type { Capability } from '@metaontic/media-contracts'
import { MediaError } from '@metaontic/media-shared'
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
  migratePreferences,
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

export function credentialRef(value: Preferences, capability: Capability) {
  return value.imageUseVideoKey || capability === 'video'
    ? reference
    : capability === 'image'
      ? refs.imageApiKey
      : refs.textApiKey
}
export async function resolveCredential(
  store: Credentials,
  value: Preferences,
  capability: Capability,
) {
  try {
    return (
      normalizeApiKey(
        (await store.resolve(credentialRef(value, capability)))?.value,
      ) || undefined
    )
  } catch {
    throw new MediaError('INVALID_CONFIG')
  }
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
  const migrated = migratePreferences((await unit?.loadAll())?.global)
  const { value, message } = migrated
  const configured = info.find(
    (i) => refs[i.field] === credentialRef(value, 'image'),
  )!.configured
  const writable = info.every((i) => i.writable !== false)
  const secrets = Object.fromEntries(info.map((i) => [i.field, i.configured]))
  const canReset =
    Boolean(message) ||
    info.some((i) => i.source === 'file' && store.unset) ||
    Object.keys(defaults).some(
      (k) => value[k as keyof Preferences] !== defaults[k as keyof Preferences],
    )
  const status = { value, configured, writable, secrets, canReset, message }
  if (
    action === 'status' ||
    (migrated.unsupported && action !== 'reset') ||
    (message && action === 'test')
  )
    return status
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
        message: (
          await testConnection(
            draft || (await store.resolve(reference))?.value || '',
          )
        ).message,
      }
    const cache = new Map<string, ReturnType<typeof testConnection>>()
    const labels = ['视频模型', '图片模型', '文本模型']
    const selected = [value.model, value.imageModel, value.textModel]
    let models: string[] = []
    const checks = await Promise.all(
      (['video', 'image', 'text'] as const).map(async (capability, i) => {
        const key = await resolveCredential(store, value, capability)
        if (!key)
          return { label: labels[i], ok: false, message: '尚未配置 API密钥' }
        if (!cache.has(key)) {
          cache.set(key, testConnection(key))
        }
        const result = await cache.get(key)!
        const { message, models: ids = [] } = result
        if (i === 2)
          models = ids.filter(
            (id) =>
              !/seedance|seedream|image|video|audio|embed|rerank/i.test(id),
          )
        const ok = result.success && ids.includes(selected[i])
        return {
          label: labels[i],
          ok,
          message: ok
            ? '鉴权接口响应正常，当前模型已列出。'
            : result.success
              ? '连接成功，未列出当前模型。'
              : message,
        }
      }),
    )
    return { ...status, checks, models }
  }
  if (!writable) throw Error('配置只读')
  const reset = action === 'reset'
  const next = reset
    ? defaults
    : input?.value
      ? { ...defaults, ...input.value }
      : value
  const invalid = invalidSettings(next)
  if (invalid) return { ...status, message: invalid }
  const keys: Keys = input?.keys ?? { apiKey: draft }
  const changes = new Map<Secret, string>()
  try {
    if (!reset && input) {
      const content = JSON.stringify(next)
      for (const { field, configured } of info) {
        const saved = configured
          ? (await store.resolve(refs[field]))?.value
          : undefined
        if ([saved, keys[field]].some((k) => k && content.includes(k)))
          return { ...status, message: '设置中不能包含凭证' }
      }
    }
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
  // 全部新凭证通过鉴权后再写入，避免独立账户部分更新。
  const verified = new Set<string>()
  for (const [field, key] of changes) {
    if (!key || verified.has(key)) continue
    const check = await testConnection(key)
    if (!check.success) {
      const labels = { apiKey: '主', imageApiKey: '图片', textApiKey: '文本' }
      return {
        ...status,
        message: labels[field] + '密钥验证失败，设置未保存。' + check.message,
      }
    }
    verified.add(key)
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
    throw new MediaError('INVALID_CONFIG', error)
  }
  const updated = await settingsAction(store, 'status', undefined, unit)
  return {
    ...updated,
    saved: true,
    message: reset ? '插件已重置。' : '设置已保存，下次请求生效。',
  }
}
