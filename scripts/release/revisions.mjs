import { connectorDirectory, connectorFile } from './workbuddy-layout.mjs'
import {
  defaultConnectorId,
  mediaConnectorDefinition,
} from '../build/products.mjs'
import { targetKey } from './targets.mjs'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  copyFileSync,
  mkdirSync,
  renameSync,
  rmSync,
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
import { atomic } from './journal.mjs'
import { sums } from './archive.mjs'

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

export function checkConnector(
  file,
  version,
  mcpVersion,
  id = defaultConnectorId,
) {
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
  assert.equal(meta.source, id)
  const config = unzip('-p', file, 'mcp.json')
  assert(!config.includes('{{'))
  renderConnectorConfig(config, mcpVersion, id, { allowLegacyRegistry: true })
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

export function connectorDeliveryPath(
  version,
  root = 'releases',
  id = defaultConnectorId,
) {
  return join(
    connectorDeliveryDir(version, root, id),
    connectorFile(id, version),
  )
}
export function connectorDeliveryDir(
  version,
  root = 'releases',
  id = defaultConnectorId,
) {
  mediaConnectorDefinition(id)
  return connectorDirectory(root, version, id)
}
export function connectorManifestPath(
  version,
  root = 'releases',
  id = defaultConnectorId,
) {
  return join(connectorDeliveryDir(version, root, id), 'manifest.json')
}

// 新规范只在 releases/{version}/workbuddy/connector/<id>/ 保留提审版 ZIP、清单和校验和。
export function writeConnectorDelivery({
  version,
  zip,
  manifest,
  root = 'releases',
  id = defaultConnectorId,
}) {
  const dir = connectorDeliveryDir(version, root, id)
  const output = connectorDeliveryPath(version, root, id)
  assert.equal(manifest.file, id + '-connector-' + version + '.zip')
  checkConnector(zip, version, manifest.mcpDependencyVersion, id)
  if (id === defaultConnectorId)
    assert(
      !existsSync(join(dirname(dir), manifest.file)),
      '旧版同版本连接器已存在，请递增版本',
    )
  mkdirSync(dir, { recursive: true })
  if (existsSync(output)) {
    assert(
      readFileSync(output).equals(readFileSync(zip)),
      '拒绝覆盖已有提审 Connector 归档，请递增 Connector 版本',
    )
  } else {
    const temp = output + '.tmp-' + process.pid
    try {
      copyFileSync(zip, temp)
      renameSync(temp, output)
    } finally {
      rmSync(temp, { force: true })
    }
  }
  atomic(join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n')
  atomic(
    join(dir, 'checksums.sha256'),
    manifest.sha256 + '  ' + manifest.file + '\n',
  )
  return output
}

export function readConnectorDelivery(
  version,
  root = 'releases',
  id = defaultConnectorId,
) {
  let dir = connectorDeliveryDir(version, root, id)
  // 旧版默认连接器没有 ID 目录。新归档残缺时不能用旧包替代。
  if (id === defaultConnectorId && !existsSync(dir)) dir = dirname(dir)
  const file = join(dir, connectorFile(id, version))
  const manifestFile = join(dir, 'manifest.json')
  if (!existsSync(file) || !existsSync(manifestFile)) return null
  try {
    const record = JSON.parse(readFileSync(manifestFile, 'utf8'))
    assert.equal(record.connectorVersion, version)
    assert.equal(record.file, id + '-connector-' + version + '.zip')
    const bytes = readFileSync(file)
    assert.equal(
      createHash('sha256').update(bytes).digest('hex'),
      record.sha256,
    )
    assert.equal(
      createHash('sha512').update(bytes).digest('hex'),
      record.sha512,
    )
    assert.equal(record.size, bytes.length)
    assert.match(record.mcpIntegrity, /^sha512-[A-Za-z0-9+/]{86}==$/)
    assert.equal(record.mcpRegistry, 'https://registry.npmjs.org/')
    assert.equal(
      readFileSync(join(dir, 'checksums.sha256'), 'utf8'),
      record.sha256 + '  ' + record.file + '\n',
    )
    checkConnector(file, version, record.mcpDependencyVersion, id)
    const verified =
      record.npmRemoteVerified === true && record.protocolVerified === true
    return {
      connectorVersion: version,
      mcpDependencyVersion: record.mcpDependencyVersion,
      file,
      verified,
      status: verified ? '验收通过，市场状态未确认' : '仅本地验收',
      record,
    }
  } catch {
    return {
      connectorVersion: version,
      mcpDependencyVersion: null,
      file,
      verified: false,
      status: '产物不完整或校验失败',
      record: null,
    }
  }
}

// 把正式提审版同步进版本归档清单，保持单目录、四产物和校验和一致。
export function recordConnectorInRelease(
  version,
  manifest,
  root = 'releases',
  id = defaultConnectorId,
) {
  const dir = join(root, version)
  const legacyFile = join(dir, 'release-manifest.json')
  if (!existsSync(legacyFile)) return
  const legacy = JSON.parse(readFileSync(legacyFile, 'utf8'))
  const digest = Buffer.from(manifest.sha512, 'hex').toString('base64')
  const artifact = {
    artifactName: manifest.file,
    artifactType: 'connector',
    relativePath: 'workbuddy/connector/' + id + '/' + manifest.file,
    fileSize: manifest.size,
    sha256: manifest.sha256,
    sha512: manifest.sha512,
    integrity: 'sha512-' + digest,
    buildStatus: 'success',
    verifyStatus: 'passed',
    publishStatus: 'not-published',
    registryStatus: 'not-checked',
    mirrorStatus: 'not-requested',
    reviewStatus: 'not-submitted',
    errorMessage: null,
    mcpDependencyVersion: manifest.mcpDependencyVersion,
    mcpIntegrity: manifest.mcpIntegrity,
    mcpRegistry: manifest.mcpRegistry,
    npmRemoteVerified: manifest.npmRemoteVerified,
    protocolVerified: manifest.protocolVerified,
    sourceCommit: manifest.sourceCommit,
  }
  const key = targetKey('connector', id)
  // 独立提审不得把未选择的连接器写入历史工程任务。
  if (!Object.hasOwn(legacy.artifacts, key)) return
  legacy.artifacts[key] = artifact
  if (id === defaultConnectorId)
    legacy.mcpDependencyVersion = manifest.mcpDependencyVersion
  legacy.updatedAt = new Date().toISOString()
  atomic(legacyFile, JSON.stringify(legacy, null, 2) + '\n')
  const sealedFile = join(dir, 'manifest.json')
  if (!existsSync(sealedFile)) return
  const sealed = JSON.parse(readFileSync(sealedFile, 'utf8'))
  sealed.artifacts[key] = { ...artifact }
  if (id === defaultConnectorId)
    sealed.mcpDependencyVersion = manifest.mcpDependencyVersion
  atomic(sealedFile, JSON.stringify(sealed, null, 2) + '\n')
  const checksums = sums(sealed)
  atomic(join(dir, 'checksums.sha256'), checksums)
  const statusFile = join(dir, 'release-status.json')
  if (existsSync(statusFile)) {
    const state = JSON.parse(readFileSync(statusFile, 'utf8'))
    state.checksum = createHash('sha256').update(checksums).digest('hex')
    state.updatedAt = new Date().toISOString()
    atomic(statusFile, JSON.stringify(state, null, 2) + '\n')
  }
}

// 兼容历史归档：旧版本修订目录只读保留，新版本直接使用单目录提审版。
export function syncConnectorDelivery(
  version,
  root = 'releases',
  id = defaultConnectorId,
) {
  const current = readConnectorDelivery(version, root, id)
  if (current?.verified) return current.file
  assert.equal(id, defaultConnectorId, '新连接器不使用旧修订目录')
  const legacy = revisionReport(
    connectorRevisionsDir(version, root),
    version,
  )[0]
  assert(legacy?.verified, '尚未完成正式 Connector 验收')
  const output = connectorDeliveryPath(version, root, id)
  mkdirSync(dirname(output), { recursive: true })
  if (!existsSync(output)) copyFileSync(legacy.file, output)
  else
    assert(
      readFileSync(output).equals(readFileSync(legacy.file)),
      '交付副本与验收修订不一致',
    )
  return output
}
