import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { assertReleaseVersion } from '../build/connector-config.mjs'

const registry = 'https://registry.npmjs.org'
const name = 'metaontic-media-mcp'

export class McpRegistryError extends Error {
  constructor(code, message) {
    super(message)
    this.code = code
  }
}

async function fetchMetadata(selector, request, packageName = name) {
  const response = await request(`${registry}/${packageName}/${selector}`, {
    redirect: 'error',
    signal: AbortSignal.timeout(20000),
  })
  if (!response.ok)
    throw new McpRegistryError(
      response.status === 404
        ? 'MCP_VERSION_NOT_FOUND'
        : 'MCP_REGISTRY_HTTP_ERROR',
      '查询 npm MCP 失败：' + response.status,
    )
  const record = await response.json()
  assert.equal(record.name, packageName)
  assertReleaseVersion(record.version)
  if (record.deprecated)
    throw new McpRegistryError(
      'MCP_VERSION_DEPRECATED',
      '拒绝使用已弃用 MCP 版本',
    )
  assert.match(record.dist?.integrity ?? '', /^sha512-[A-Za-z0-9+/]{86}==$/)
  const tarball = new URL(record.dist.tarball)
  assert.equal(tarball.origin, registry)
  assert(!tarball.username && !tarball.password)
  return record
}

// latest 只在构建前查询一次；后续全部按精确版本验证，不跟随浮动标签。
export async function resolvePublishedMcp(
  override,
  request = fetch,
  packageName = name,
) {
  const selected =
    override === undefined ? 'latest' : assertReleaseVersion(override)
  const record = await fetchMetadata(selected, request, packageName)
  if (override !== undefined) assert.equal(record.version, override)
  else {
    const exact = await fetchMetadata(record.version, request, packageName)
    assert.equal(exact.version, record.version)
    assert.equal(
      exact.dist.integrity,
      record.dist.integrity,
      'npm 标签与精确版本摘要不一致',
    )
    assert.equal(
      exact.dist.tarball,
      record.dist.tarball,
      'npm 标签与精确版本下载地址不一致',
    )
  }
  return {
    version: record.version,
    integrity: record.dist.integrity,
    tarball: record.dist.tarball,
  }
}

// 默认仍查询官方 latest；若稳定标签落后于仓库中已明确锁定的专家依赖，
// 选择该精确版本（不跟随 next 标签），且仍须下载校验并通过全部工具验收。
function compareVersion(a, b) {
  const left = assertReleaseVersion(a).split('.').map(Number)
  const right = assertReleaseVersion(b).split('.').map(Number)
  for (let i = 0; i < left.length; i++) {
    if (left[i] !== right[i]) return left[i] - right[i]
  }
  return 0
}

export async function resolveConnectorPublishedMcp(
  override,
  { pins = [], request = fetch } = {},
) {
  if (override !== undefined)
    return {
      ...(await resolvePublishedMcp(override, request)),
      selectedVia: 'explicit',
    }
  const latest = await resolvePublishedMcp(undefined, request)
  const pin = pins.map(assertReleaseVersion).sort(compareVersion).at(-1)
  if (pin && compareVersion(pin, latest.version) > 0)
    return {
      ...(await resolvePublishedMcp(pin, request)),
      selectedVia: 'expert-pin',
    }
  return { ...latest, selectedVia: 'latest' }
}

export async function downloadPublishedMcp(record, request = fetch) {
  const response = await request(record.tarball, {
    redirect: 'error',
    signal: AbortSignal.timeout(60000),
  })
  if (!response.ok)
    throw new McpRegistryError('MCP_DOWNLOAD_FAILED', '无法下载 MCP npm 包')
  const bytes = Buffer.from(await response.arrayBuffer())
  const digest = createHash('sha512').update(bytes).digest('base64')
  if ('sha512-' + digest !== record.integrity)
    throw new McpRegistryError(
      'MCP_INTEGRITY_MISMATCH',
      'npm MCP integrity 不匹配',
    )
  return bytes
}
