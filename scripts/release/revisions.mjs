import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, lstatSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { renderConnectorConfig } from '../build/connector-config.mjs'

export function revisionNumbers(dir) {
  if (!existsSync(dir)) return []
  return readdirSync(dir)
    .filter((s) => /^r[1-9]\d*$/.test(s))
    .map((s) => Number(s.slice(1)))
    .sort((a, b) => b - a)
}

export function checkConnector(file, version) {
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
  assert(!config.includes('{{VERSION}}'))
  renderConnectorConfig(config, version)
}

export function revisionReport(dir, version) {
  const base = join(dir, 'workbuddy', 'revisions')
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
          record.mcpDependencyVersion === version &&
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
      checkConnector(file, version)
      const verified =
        record.npmRemoteVerified === true && record.protocolVerified === true
      return {
        revision,
        file,
        verified,
        status: verified ? '验收通过，市场状态未确认' : '仅本地验收',
      }
    } catch {
      return { revision, verified: false, status: '产物不完整或校验失败' }
    }
  })
}
