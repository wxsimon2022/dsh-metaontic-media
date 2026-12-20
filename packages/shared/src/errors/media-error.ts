const messages = {
  CONFIG_MISSING: '缺少配置',
  INVALID_CONFIG: '配置无效',
  RUNTIME_NOT_READY: '运行时尚未就绪',
  RUNTIME_DISPOSED: '运行时已释放',
  TOOL_NOT_FOUND: '工具不存在',
  TOOL_ALREADY_REGISTERED: '工具已注册',
  INVALID_ARGUMENT: '输入参数无效',
  TOOL_EXECUTION_FAILED: '工具执行失败',
  DISPOSE_FAILED: '资源释放失败',
}
export type ErrorCode = keyof typeof messages
export class MediaError extends Error {
  constructor(
    readonly code: ErrorCode,
    cause?: unknown,
    readonly details?: Readonly<Record<string, boolean | number>>,
  ) {
    super(messages[code], {
      cause: cause === undefined ? undefined : '[已隐藏]',
    })
    this.name = 'MediaError'
  }
  toJSON() {
    return { code: this.code, message: messages[this.code] }
  }
}
export function toMediaError(error: unknown, code: ErrorCode) {
  return error instanceof MediaError && Object.hasOwn(messages, error.code)
    ? new MediaError(error.code, error)
    : new MediaError(code, error)
}
export function sanitize(message: string, secret?: string) {
  const text = secret ? message.replaceAll(secret, '[已隐藏]') : message
  return text.replace(
    /(bearer\s+|(?:api[_-]?key|token|authorization)["']?\s*[:=]\s*["']?)[^\r\n]+/gi,
    '$1[已隐藏]',
  )
}
