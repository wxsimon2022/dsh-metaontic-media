export interface ClientOptions {
  readonly getToken: () => Promise<string>
}
import {
  METAONTIC_BASE_URL,
  CONNECTION_TIMEOUT_MS,
  normalizeApiKey,
} from '@metaontic/media-shared'

const invalid = 'API Key 无效，请检查后重试'
const unavailable = '服务暂时不可用'
export async function testConnection(raw: string): Promise<string> {
  let key: string
  try {
    key = normalizeApiKey(raw)
  } catch {
    return invalid
  }
  if (!key) return invalid
  const signal = AbortSignal.timeout(CONNECTION_TIMEOUT_MS)
  try {
    const response = await fetch(METAONTIC_BASE_URL + '/models', {
      method: 'GET',
      headers: { Authorization: 'Bearer ' + key },
      redirect: 'manual',
      cache: 'no-store',
      credentials: 'omit',
      signal,
    })
    if (response.status === 401) return invalid
    if (response.status === 403) return '当前账户权限不足'
    if (response.status === 408 || response.status === 504) return '请求超时'
    if (response.status !== 200 || response.redirected) return unavailable
    const result: unknown = await response.json()
    return result &&
      typeof result === 'object' &&
      'data' in result &&
      Array.isArray(result.data) &&
      !('error' in result)
      ? '连接成功，API Key 验证通过。'
      : unavailable
  } catch (error) {
    if (
      signal.aborted ||
      (error instanceof Error && error.name === 'TimeoutError')
    )
      return '请求超时'
    return error instanceof SyntaxError ? unavailable : '网络连接失败'
  }
}
