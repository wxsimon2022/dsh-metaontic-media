import { mediaModels, defaultModels } from '@metaontic/media-shared'
export const settingsPath = '/plugins/dsh-metaontic-media/settings'
export type SettingsAction = 'status' | 'test' | 'save' | 'reset' | 'update'
export const choices = {
  ...mediaModels,
  ratio: ['16:9', '9:16', '4:3', '3:4', '1:1', 'adaptive'],
  mergeMode: ['copy', 'reencode'],
}
export const defaults = {
  schemaVersion: 1,
  imageUseVideoKey: true,
  imageModelExplicit: false,
  model: String(defaultModels.video),
  imageModel: String(defaultModels.image),
  textModel: String(defaultModels.text),
  ratio: 'adaptive',
  generateAudio: true,
  watermark: false,
  mergeMode: 'copy',
  seamTrimSeconds: '',
  pollIntervalMs: 5000,
  maxWaitMs: 600000,
  ffmpegBinary: 'ffmpeg',
  ffprobeBinary: 'ffprobe',
  usageStatsEnabled: true,
  sidebarAssistantEnabled: false,
}
export type Preferences = typeof defaults
export const secretFields = ['apiKey', 'imageApiKey', 'textApiKey'] as const
export type Secret = (typeof secretFields)[number]
export type Keys = Partial<Record<Secret, string>>
export interface SettingsResponse {
  configured: boolean
  message: string
  saved?: boolean
  writable?: boolean
  canReset?: boolean
  latest?: string
  value?: Preferences
  secrets?: Partial<Record<Secret, boolean>>
  checks?: { label: string; ok: boolean; message: string }[]
  models?: string[]
}
export function invalidSettings(p: Preferences) {
  if (
    !p ||
    typeof p !== 'object' ||
    Array.isArray(p) ||
    p.schemaVersion !== defaults.schemaVersion ||
    Object.keys(p).some((k) => !Object.hasOwn(defaults, k))
  )
    return '配置字段无效'
  for (const name of Object.keys(defaults) as (keyof Preferences)[]) {
    const v = p[name]
    if (typeof v !== typeof defaults[name] || String(v).length > 1024)
      return '配置字段无效'
    if (
      name in choices &&
      !Array.from<string>(choices[name as keyof typeof choices]).includes(
        String(v),
      ) &&
      !(name === 'textModel' && /^[\w .:/-]{1,128}$/.test(String(v)))
    )
      return '模型或选项无效'
  }
  if (
    ![p.pollIntervalMs, p.maxWaitMs].every(
      (v) => Number.isSafeInteger(v) && v >= 1000,
    ) ||
    p.maxWaitMs < p.pollIntervalMs
  )
    return '至少 1 秒，最长等待时间不得小于查询间隔。'
  if (
    p.seamTrimSeconds.trim() &&
    !p.seamTrimSeconds
      .split(',')
      .every((s) => /^\d+(\.\d+)?$/.test(s.trim()) && Number(s) <= 3)
  )
    return '接缝裁剪请填写 0–3 秒的数值，多段用英文逗号分隔。'
  return ''
}

export function migratePreferences(raw: unknown) {
  const value = { ...defaults }
  if (raw === undefined) return { value, message: '' }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw))
    return { value, message: '设置损坏，请核对后保存或重置。' }
  const source = raw as Record<string, unknown>
  if (
    source.schemaVersion !== undefined &&
    source.schemaVersion !== 1 &&
    source.schemaVersion !== 0
  )
    return {
      value,
      message: '设置版本不兼容，请升级插件或重置。',
      unsupported: true,
    }
  const invalid: string[] = []
  for (const name of Object.keys(defaults) as (keyof Preferences)[]) {
    if (name === 'schemaVersion' || !Object.hasOwn(source, name)) continue
    const candidate = { ...defaults, [name]: source[name] }
    if (name === 'pollIntervalMs' && typeof source[name] === 'number')
      candidate.maxWaitMs = Math.max(defaults.maxWaitMs, source[name])
    if (invalidSettings(candidate)) invalid.push(name)
    else Object.assign(value, { [name]: source[name] })
  }
  if (value.maxWaitMs < value.pollIntervalMs) {
    invalid.push('maxWaitMs')
    value.maxWaitMs = Math.max(value.pollIntervalMs, defaults.maxWaitMs)
  }
  return {
    value,
    message: invalid.length
      ? '异常设置已临时恢复默认值，请核对后保存：' + invalid.join('、')
      : '',
  }
}
