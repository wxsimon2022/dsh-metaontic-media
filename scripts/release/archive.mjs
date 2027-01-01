import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import {
  existsSync,
  readFileSync,
  lstatSync,
  copyFileSync,
  mkdirSync,
  constants,
} from 'node:fs'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { assertArtifactIntegrity } from './release-state.mjs'
import { read, save, atomic } from './journal.mjs'
import { targetType } from './targets.mjs'
import { names, output } from './check.mjs'

export const sha = (file) =>
  createHash('sha256').update(readFileSync(file)).digest('hex')
export function copyExact(source, destination) {
  if (!existsSync(destination))
    copyFileSync(source, destination, constants.COPYFILE_EXCL)
  assert(
    lstatSync(destination).isFile() && sha(source) === sha(destination),
    '同名归档不一致 ' + destination,
  )
}
export function scan(file) {
  const zip = file.endsWith('.zip')
  const contents = execFileSync(
    zip ? 'unzip' : 'tar',
    zip ? ['-p', file] : ['-xOzf', file],
    { maxBuffer: 100 * 1024 * 1024 },
  ).toString()
  assert(
    !/-----BEGIN [A-Z ]*PRIVATE KEY-----|npm_[A-Za-z0-9]{36,}|(?:_authToken|METAONTIC_API_KEY)\s*=\s*[A-Za-z0-9_-]{16,}/.test(
      contents,
    ),
    '产物可能包含敏感信息 ' + file,
  )
}
export function sums(manifest) {
  return Object.values(manifest.artifacts)
    .filter((r) => r.sha256)
    .map((r) => r.sha256 + '  ' + r.relativePath + '\n')
    .join('')
}
// 老归档可能保留没有实际 Connector 的根版本占位；只验证，不迁移历史。
function checkCandidateDependency(manifest, state) {
  if (
    Object.keys(manifest.artifacts).some(
      (key) => targetType(key) === 'connector',
    )
  ) {
    assert.equal(
      manifest.mcpDependencyVersion,
      state.connectorChannel ?? state.targetVersion,
    )
  } else {
    assert(
      manifest.mcpDependencyVersion === null ||
        manifest.mcpDependencyVersion === state.targetVersion,
      'npm 独立归档不应引用 Connector 依赖',
    )
  }
}
export function seal(dir, state) {
  const file = join(dir, 'manifest.json')
  const legacy = read(join(dir, 'release-manifest.json'))
  assert.equal(legacy.version, state.targetVersion)
  checkCandidateDependency(legacy, state)
  assert.deepEqual(
    Object.keys(legacy.artifacts).sort(),
    (state.artifactTargets ?? state.targets)?.slice().sort() ?? [
      'connector',
      'dsh',
      'expert',
      'mcp',
    ],
  )
  const manifest = {
    ...legacy,
    gitTag: state.gitTag ?? 'v' + legacy.version,
    gitCommit: state.base,
    builtAt: legacy.updatedAt,
    nodeVersion: process.version,
    pnpmVersion: output('pnpm', '-v'),
  }
  if (Object.keys(manifest.artifacts).some((key) => names[key]))
    mkdirSync(join(dir, 'npm'), { recursive: true })
  for (const [k, r] of Object.entries(manifest.artifacts)) {
    if (targetType(k) === 'connector' && r.buildStatus === 'pending') continue
    assert.equal(r.verifyStatus, 'passed')
    const source = join(dir, r.relativePath)
    assertArtifactIntegrity(r, readFileSync(source))
    scan(source)
    r.sha256 = sha(source)
    if (names[k]) {
      assert.equal(r.artifactName, names[k] + '-' + legacy.version + '.tgz')
      r.relativePath = 'npm/' + r.artifactName
      copyExact(source, join(dir, r.relativePath))
    }
  }
  copyExact('CHANGELOG.md', join(dir, 'CHANGELOG.md'))
  if (existsSync(file))
    assert.deepEqual(read(file), manifest, '禁止覆盖历史清单')
  else save(file, manifest)
  const checks = join(dir, 'checksums.sha256')
  if (existsSync(checks))
    assert.equal(readFileSync(checks, 'utf8'), sums(manifest))
  else atomic(checks, sums(manifest))
  return sha(checks)
}
export function validate(dir, state) {
  const manifest = read(join(dir, 'manifest.json'))
  const legacy = read(join(dir, 'release-manifest.json'))
  assert.equal(manifest.version, state.targetVersion)
  checkCandidateDependency(manifest, state)
  assert.equal(legacy.mcpDependencyVersion, manifest.mcpDependencyVersion)
  assert.equal(manifest.gitTag, state.gitTag ?? 'v' + state.targetVersion)
  assert.equal(manifest.gitCommit, state.commit ?? state.base)
  assert.equal(sha(join(dir, 'checksums.sha256')), state.checksum)
  assert.equal(
    readFileSync(join(dir, 'checksums.sha256'), 'utf8'),
    sums(manifest),
  )
  assert.equal(sha(join(dir, 'CHANGELOG.md')), state.changelog)
  const targets = state.artifactTargets ??
    state.targets ?? ['mcp', 'dsh', 'connector', 'expert']
  assert.deepEqual(
    Object.keys(manifest.artifacts).sort(),
    targets.slice().sort(),
  )
  for (const k of targets) {
    const r = manifest.artifacts[k]
    if (targetType(k) === 'connector' && r.buildStatus === 'pending') continue
    const file = join(dir, r.relativePath)
    assert(lstatSync(file).isFile())
    assert.equal(r.fileSize, lstatSync(file).size)
    assert.equal(r.artifactName, legacy.artifacts[k].artifactName)
    if (names[k])
      assert.equal(
        r.relativePath,
        'npm/' + names[k] + '-' + state.targetVersion + '.tgz',
      )
    assert.equal(sha(file), r.sha256, k + ' SHA256 不匹配')
    assertArtifactIntegrity(r, readFileSync(file))
    assertArtifactIntegrity(legacy.artifacts[k], readFileSync(file))
    assert.equal(sha(join(dir, legacy.artifacts[k].relativePath)), r.sha256)
    assert.equal(r.verifyStatus, 'passed')
  }
  return manifest
}
