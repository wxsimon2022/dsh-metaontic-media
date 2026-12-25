import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { projectVersion } from './paths.mjs'
import { readReleaseManifest } from './manifest.mjs'

const manifest = readReleaseManifest()
assert(manifest, '当前版本没有发布清单')
assert.equal(manifest.version, projectVersion)
const stateFile = join(releaseDir, 'release-status.json')
const state = existsSync(stateFile) ? read(stateFile) : undefined
const targets =
  state?.artifactTargets ?? state?.targets ?? Object.keys(manifest.artifacts)
for (const key of targets) {
  const record = manifest.artifacts[key]
  assert(record, '缺少归档记录 ' + key)
  const path = join(releaseDir, record.relativePath)
  if (!existsSync(path) && record?.buildStatus === 'pending') {
    console.log(`${key}: pending（npm 发布后由 release:connector 生成）`)
    continue
  }
  assert(existsSync(path), `缺少产物 ${path}`)
  const digest = createHash('sha512').update(readFileSync(path)).digest()
  assert.equal(
    digest.toString('hex'),
    record.sha512,
    `${key} 文件哈希与发布清单不一致`,
  )
  assert.equal('sha512-' + digest.toString('base64'), record.integrity)
  console.log(`${key}: ${path} sha512-${digest.toString('base64')}`)
}

const remoteChecks =
  !process.argv.includes('--dry-run') && process.argv.includes('--remote')
if (remoteChecks) {
  for (const [key, name] of [
    ['education', 'metaontic-education-mcp'],
    ['mcp', 'metaontic-media-mcp'],
    ['dsh', 'dsh-metaontic-media'],
  ]) {
    if (targets && !targets.includes(key)) continue
    const response = await fetch(
      `https://registry.npmjs.org/${encodeURIComponent(name)}/${projectVersion}`,
    )
    if (response.status === 404) {
      console.log(`${name}@${projectVersion}: npm 尚未发布`)
      continue
    }
    assert.equal(response.status, 200)
    const remote = await response.json()
    assert.equal(remote.dist?.integrity, manifest.artifacts[key].integrity)
    console.log(`${name}@${projectVersion}: npm integrity 匹配`)
  }
}
console.log(
  '发布清单及本次目标归档验证通过' +
    (remoteChecks ? '；包含 npm 远程只读检查' : ''),
)

import { join } from 'node:path'
import { releaseDir } from './paths.mjs'
import { validate } from './archive.mjs'
import { read } from './journal.mjs'
if (existsSync(join(releaseDir, 'manifest.json'))) {
  validate(releaseDir, read(join(releaseDir, 'release-status.json')))
  console.log('SHA-256、SHA-512、发布归档与工作副本一致')
}
