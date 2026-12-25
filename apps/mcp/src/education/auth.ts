import { testConnection } from '@metaontic/media-sdk'

// 只有市场连接器启用验证。独立本地启动不应把继承来的媒体密钥发到网络。
export function connectorAuth(env: NodeJS.ProcessEnv, verify = testConnection) {
  const required = env.METAONTIC_EDUCATION_AUTH === 'token'
  const key = env.METAONTIC_API_KEY?.trim()
  // Chrome 子进程无需连接器凭证。
  delete env.METAONTIC_API_KEY
  let until = 0
  return async (name: string) => {
    if (!required || name === 'education_platform_close' || Date.now() < until)
      return
    if (!key || key.includes('${')) throw Error('KEY_REQUIRED')
    const result = await verify(key)
    if (!result.success)
      throw Error(
        ['INVALID_API_KEY', 'PERMISSION_DENIED', 'CONFIG_MISSING'].includes(
          result.code,
        )
          ? 'KEY_DENIED'
          : 'KEY_UNAVAILABLE',
      )
    until = Date.now() + 300000
  }
}
