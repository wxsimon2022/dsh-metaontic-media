const messages = {
  CONFIG_MISSING:
    '请配置 METAONTIC_API_KEY 环境变量，并在 https://ai.bileego.com/sign-up?aff=SuxW 获取 API Key。',
  IMAGE_UNSUPPORTED: "当前通道不支持该参考来源、数量或图片处理方式，未改用文生图",
  IMAGE_BUSY: "相同图片请求正在处理中或上次状态未知，请核对原任务，勿重复提交",
  IMAGE_IMPORT_DENIED: "只允许导入已授权 imports 目录中的普通图片文件，或引用当前会话的素材 ID",
  IMAGE_PROCESSING_FAILED: "原始结果已保存，本地转换失败，请使用原图，不要再次提交模型请求",
  IMAGE_AUTH: '图片服务鉴权失败，请检查 API Key 和账户图片权限',
  IMAGE_TIMEOUT: '图片任务等待超时，请先核对任务记录，不要重复提交',
  IMAGE_FAILED: '图片任务已失败或取消',
  IMAGE_UNKNOWN: '图片任务状态不明，请核对服务端记录，不要重复提交',
  IMAGE_INVALID: '未取得有效的图片文件，请核对原任务，不要重复提交',
  IMAGE_SAVE_FAILED: '已生成图片但本地保存失败，请核对原任务，不要重复提交',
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
