const messages = {
  STUDIO_CONFLICT: '资料已更新，请重新读取当前修订后合并改动。',
  STUDIO_UNAVAILABLE: '当前宿主不支持本地工作室存储或文件交付。',
  STUDIO_LIMIT: '资料或导出包超过容量限制，请分批处理。',
  MODEL_UNKNOWN:
    '模型名称未知、已失效或未启用。请用 media_model_list 查看可用名称，或重置对应模型偏好。',
  MODEL_AMBIGUOUS:
    '模型名称不明确，请用 media_model_list 查询并指定完整展示名。',
  PREFERENCES_READ_FAILED: '无法安全读取模型偏好，请检查配置文件或宿主设置。',
  PREFERENCES_WRITE_FAILED: '模型偏好保存失败，请检查配置写入权限。',

  IMAGE_REFERENCE_FAILED:
    '参考图下载失败。仅允许公网 HTTPS 图片直链，不接受内网地址、重定向或超限文件，未提交模型请求。',
  IMAGE_SIZE_CONFLICT:
    '指定的宽高与比例冲突，请确认以像素尺寸还是比例为准，尚未提交图片任务。',
  IMAGE_SIZE_LIMIT:
    '目标宽高每边需在 1 至 4096 像素之间。请确认可接受的替代尺寸。',
  IMAGE_BYTE_LIMIT:
    '保留当前尺寸和透明度无法压到指定大小，请确认是否允许缩小尺寸或放宽文件大小限制。',
  CONFIG_MISSING:
    '请配置 METAONTIC_API_KEY 环境变量，并在 https://ai.bileego.com/sign-up?aff=SuxW 获取 API Key。',
  IMAGE_UNSUPPORTED:
    '当前通道不支持该参考来源、数量或图片处理方式，未改用文生图',
  IMAGE_BUSY: '相同图片请求正在处理中或上次状态未知，请核对原任务，勿重复提交',
  IMAGE_IMPORT_DENIED:
    '只允许导入已授权 imports 目录中的普通图片文件，或引用当前会话的素材 ID',
  IMAGE_EDIT_REJECTED:
    '渠道拒绝编辑请求，请检查参考图格式、数量、大小和模型权限，未自动重提',
  IMAGE_AUTH: '图片服务鉴权失败，请检查 API Key 和账户图片权限',
  IMAGE_TIMEOUT: '图片任务等待超时，请先核对任务记录，不要重复提交',
  IMAGE_FAILED: '图片任务已失败或取消',
  IMAGE_UNKNOWN:
    '图片提交或查询结果未确认。有 taskId 时用 image_task_get 查询原任务，否则核对服务端记录。保留原 requestId，不要重复提交',
  IMAGE_INVALID:
    '图片文件缺失或未通过格式、大小或完整性校验。已有素材用 asset_get 核对 assetId 和 versionId，异步任务用 image_task_get 查询原 taskId，不要重复提交',
  IMAGE_SAVE_FAILED: '已生成图片但本地保存失败，请核对原任务，不要重复提交',
  VIDEO_UNSUPPORTED:
    '当前视频模型、参数或参考素材不受支持，未自动改用其他模型。',
  VIDEO_AUTH: '视频账户或凭证与原任务不一致，请核对视频密钥后查询原任务。',
  VIDEO_REJECTED: '视频渠道明确拒绝本次请求，请核对参数或账户权限。',
  VIDEO_RATE_LIMITED: '视频查询受限，请稍后查询原任务。',
  VIDEO_QUERY_FAILED: '视频任务查询暂时失败，可继续查询同一任务。',
  VIDEO_UNKNOWN: '视频任务状态不明，请核对原任务，禁止重复提交。',
  VIDEO_INVALID: '未取得有效的 MP4 视频，请查询原任务，不要重新提交。',
  VIDEO_SAVE_FAILED: '视频已生成但保存或交付失败，请取回原任务，不要重新提交。',
  INVALID_CONFIG: '配置无效',
  RUNTIME_NOT_READY: '运行时尚未就绪',
  RUNTIME_DISPOSED: '运行时已释放',
  TOOL_NOT_FOUND: '工具不存在',
  TOOL_ALREADY_REGISTERED: '工具已注册',
  INVALID_ARGUMENT: '输入参数无效',
  TOOL_EXECUTION_FAILED: '工具执行失败',
  DISPOSE_FAILED: '资源释放失败',
}
export const errorCodes = Object.freeze(Object.keys(messages))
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
