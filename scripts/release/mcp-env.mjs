import { join } from 'node:path'
import { officialNpmRegistry } from '../build/connector-config.mjs'

// 子进程只获得本次验收的测试凭证和必要运行环境。官方 registry 联网
// 可使用无账号密码的网络代理及 CA 信任配置；绝不继承 npmrc、真实 Key 或代理密码。
export function mcpProbeEnvironment(
  cwd,
  apiKey,
  offline,
  registry = officialNpmRegistry,
  source = process.env,
) {
  const env = {}
  for (const key of [
    'PATH',
    'SystemRoot',
    'SYSTEMROOT',
    'WINDIR',
    'COMSPEC',
    'PATHEXT',
    'NODE_EXTRA_CA_CERTS',
    'SSL_CERT_FILE',
    'SSL_CERT_DIR',
  ]) {
    if (source[key] !== undefined) env[key] = source[key]
  }
  if (!offline) {
    for (const key of [
      'HTTP_PROXY',
      'HTTPS_PROXY',
      'ALL_PROXY',
      'http_proxy',
      'https_proxy',
      'all_proxy',
      'npm_config_proxy',
      'npm_config_https_proxy',
    ]) {
      try {
        const url = new URL(source[key])
        if (
          ['http:', 'https:'].includes(url.protocol) &&
          !url.username &&
          !url.password &&
          !url.search &&
          !url.hash &&
          url.pathname === '/'
        )
          env[key] = source[key]
      } catch {
        // 不传递无法确认安全的代理配置。
      }
    }
    for (const key of ['NO_PROXY', 'no_proxy']) {
      if (
        typeof source[key] === 'string' &&
        /^[\w.,*:/\s-]*$/.test(source[key])
      )
        env[key] = source[key]
    }
    if (source.NODE_USE_ENV_PROXY === '1') env.NODE_USE_ENV_PROXY = '1'
  }
  return {
    ...env,
    HOME: cwd,
    USERPROFILE: cwd,
    APPDATA: cwd,
    LOCALAPPDATA: cwd,
    XDG_CONFIG_HOME: cwd,
    XDG_DATA_HOME: cwd,
    METAONTIC_API_KEY: apiKey,
    npm_config_cache: join(cwd, '.npm-cache'),
    npm_config_userconfig: join(cwd, 'empty.npmrc'),
    npm_config_globalconfig: join(cwd, 'empty-global.npmrc'),
    npm_config_offline: offline ? 'true' : 'false',
    npm_config_ignore_scripts: 'true',
    npm_config_registry: registry,
    npm_config_fetch_retries: '0',
  }
}
