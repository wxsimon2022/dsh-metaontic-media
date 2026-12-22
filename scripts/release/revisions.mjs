import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  mkdirSync,
  renameSync,
  rmSync,
  writeFileSync,
  existsSync,
  lstatSync,
  readFileSync,
  readdirSync,
} from 'node:fs'
import { dirname, join } from 'node:path'
import {
  assertReleaseVersion,
  renderConnectorConfig,
} from '../build/connector-config.mjs'

export function revisionNumbers(dir) {
  if (!existsSync(dir)) return []
  return readdirSync(dir)
    .filter((s) => /^r[1-9]\d*$/.test(s))
    .map((s) => Number(s.slice(1)))
    .sort((a, b) => b - a)
}

export function connectorRevisionsDir(version, root = 'releases') {
  return join(
    root,
    'workbuddy',
    'connector',
    assertReleaseVersion(version),
    'revisions',
  )
}

export function checkConnector(file, version, mcpVersion) {
  assert(lstatSync(file).isFile())
  const unzip = (...args) => execFileSync('unzip', args, { encoding: 'utf8' })
  assert.deepEqual(unzip('-Z1', file).trim().split('\n').sort(), [
    'connector-meta.json',
    'icon.png',
    'mcp.json',
    'token-schema.json',
  ])
  execFileSync('unzip', ['-tq', file])
  const meta = JSON.parse(unzip('-p', file, 'connector-meta.json'))
  assert.equal(meta.version, version)
  assert.equal(meta.source, 'metaontic-ai')
  const config = unzip('-p', file, 'mcp.json')
  assert(!config.includes('{{'))
  renderConnectorConfig(config, mcpVersion)
}

export function revisionReport(base, version) {
  return revisionNumbers(base).map((n) => {
    const revision = 'r' + n
    const folder = join(base, revision)
    try {
      assert(lstatSync(folder).isDirectory())
      const record = JSON.parse(
        readFileSync(join(folder, 'manifest.json'), 'utf8'),
      )
      assert(
        record.productVersion === version &&
          record.connectorRevision === revision,
      )
      const file = join(
        folder,
        `metaontic-ai-connector-${version}-${revision}.zip`,
      )
      assert(lstatSync(file).isFile())
      const bytes = readFileSync(file)
      assert.equal(
        createHash('sha256').update(bytes).digest('hex'),
        record.sha256,
      )
      if (record.connectorVersion !== undefined) {
        assert.equal(record.connectorVersion, version)
        assert.equal(
          record.file,
          `metaontic-ai-connector-${version}-${revision}.zip`,
        )
        assert.equal(record.size, bytes.length)
        assert.equal(
          createHash('sha512').update(bytes).digest('hex'),
          record.sha512,
        )
        assert.match(record.mcpIntegrity, /^sha512-[A-Za-z0-9+/]{86}==$/)
        assert.equal(record.mcpRegistry, 'https://registry.npmjs.org/')
      } else {
        // 旧修订格式在解耦前只能使用同版本 MCP。
        assert.equal(record.mcpDependencyVersion, version)
      }
      checkConnector(file, version, record.mcpDependencyVersion)
      const verified =
        record.npmRemoteVerified === true && record.protocolVerified === true
      return {
        revision,
        connectorVersion: version,
        mcpDependencyVersion: record.mcpDependencyVersion,
        file,
        verified,
        status: verified ? '验收通过，市场状态未确认' : '仅本地验收',
      }
    } catch {
      return { revision, verified: false, status: '产物不完整或校验失败' }
    }
  })
}

export function connectorDeliveryPath(version, root = 'releases') {
  return join(
    root,
    assertReleaseVersion(version),
    'workbuddy',
    'connector',
    'metaontic-ai-connector-' + version + '.zip',
  )
}

// 在发布锁内更新交付副本，修订目录始终保留原始 ZIP 和校验记录。
export function syncConnectorDelivery(version, root = 'releases') {
  const base = connectorRevisionsDir(version, root)
  const latest = revisionReport(base, version)[0]
  assert(latest?.verified, '最新 Connector 修订未通过验收')
  const output = connectorDeliveryPath(version, root)
  mkdirSync(dirname(output), { recursive: true })
  const temp = output + '.tmp-' + process.pid
  try {
    writeFileSync(temp, readFileSync(latest.file), { flag: 'wx' })
    renameSync(temp, output)
  } finally {
    rmSync(temp, { force: true })
  }
  return output
}
