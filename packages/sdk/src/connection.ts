import type {
  ConnectionClient,
  ConnectionTestResult,
} from '@metaontic/media-contracts'
import {
  CONNECTION_TIMEOUT_MS,
  METAONTIC_BASE_URL,
  normalizeApiKey,
} from '@metaontic/media-shared'

export const testConnection: ConnectionClient['testConnection'] = async (
  raw,
): Promise<ConnectionTestResult> => {
  let key: string
  try {
    key = normalizeApiKey(raw)
  } catch {
    return {
      success: false,
      code: 'INVALID_API_KEY',
      message: 'API Key 格式无效',
    }
  }
  if (!key)
    return {
      success: false,
      code: 'CONFIG_MISSING',
      message:
        '请配置 METAONTIC_API_KEY 环境变量，并在 https://ai.bileego.com/sign-up?aff=SuxW 获取 API Key。',
    }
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
    if (response.status >= 300 && response.status < 400)
      return {
        success: false,
        code: 'INVALID_RESPONSE',
        message: '服务返回重定向',
        httpStatus: response.status,
      }
    const statusCode = response.status
    if (statusCode === 401)
      return {
        success: false,
        code: 'INVALID_API_KEY',
        message: 'API Key 无效',
        httpStatus: statusCode,
      }
    if (statusCode === 403)
      return {
        success: false,
        code: 'PERMISSION_DENIED',
        message: '账户权限不足',
        httpStatus: statusCode,
      }
    if (statusCode === 429)
      return {
        success: false,
        code: 'RATE_LIMITED',
        message: '请求频率受限',
        httpStatus: statusCode,
      }
    if (statusCode === 408 || statusCode === 504)
      return {
        success: false,
        code: 'TIMEOUT',
        message: '服务请求超时',
        httpStatus: statusCode,
      }
    if (statusCode === 503 || statusCode >= 500)
      return {
        success: false,
        code: 'SERVICE_UNAVAILABLE',
        message: '模型服务暂不可用',
        httpStatus: statusCode,
      }
    if (statusCode !== 200)
      return {
        success: false,
        code: 'INVALID_RESPONSE',
        message: '模型服务返回异常状态',
        httpStatus: statusCode,
      }
    let body: unknown
    try {
      body = await response.json()
    } catch {
      return {
        success: false,
        code: 'INVALID_RESPONSE',
        message: '模型服务响应格式无效',
        httpStatus: statusCode,
      }
    }
    if (
      !body ||
      typeof body !== 'object' ||
      !('data' in body) ||
      !Array.isArray(body.data) ||
      'error' in body
    )
      return {
        success: false,
        code: 'INVALID_RESPONSE',
        message: '模型服务响应格式无效',
        httpStatus: statusCode,
      }
    const models = body.data
      .map((row) => (row && typeof row === 'object' ? row.id : undefined))
      .filter(
        (id): id is string =>
          typeof id === 'string' &&
          /^[\w .:/-]{1,128}$/.test(id) &&
          !id.includes(key) &&
          !/^sk-/i.test(id),
      )
    return {
      success: true,
      code: 'SUCCESS',
      message: 'MetaOntic AI 连接成功',
      httpStatus: statusCode,
      models: [...new Set(models)],
    }
  } catch (error) {
    const timedOut =
      signal.aborted ||
      (error instanceof Error && error.name === 'TimeoutError')
    return {
      success: false,
      code: timedOut ? 'TIMEOUT' : 'NETWORK_ERROR',
      message: timedOut ? '服务请求超时' : '网络连接失败',
    }
  }
}
