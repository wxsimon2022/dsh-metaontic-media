export function redact(value: string) {
  return value.trim() ? '[已隐藏]' : ''
}
export function tryRead<T>(read: () => T): T | undefined {
  try {
    return read()
  } catch {
    return undefined
  }
}
export * from './errors/media-error.js'
export * from './utils/providers.js'
export * from './constants/api.js'
export * from './media-service.js'
export * from './utils/manifests.js'
export * from './utils/preferences.js'

export * from './utils/exclusive-file.js'

export * from './utils/video-delivery.js'
export * from './utils/design-font.js'
