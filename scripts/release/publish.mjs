import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { execFileSync, spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { setTimeout as delay } from 'node:timers/promises'
import { artifactPaths, projectVersion } from './paths.mjs'
import { readReleaseManifest, writeReleaseManifest } from './manifest.mjs'

const kind = process.argv[2]
assert(['mcp', 'dsh', 'npm'].includes(kind), '指定 mcp、dsh 或 npm')
const dryRun = process.argv.includes('--dry-run')
const manifest = readReleaseManifest()
assert(manifest, '缺少 release-manifest.json，请先执行 release:prepare')
assert.equal(manifest.version, projectVersion)

const registry = 'https://registry.npmjs.org/'
const names = kind === 'npm' ? ['mcp', 'dsh'] : [kind]
const packages = {
  mcp: 'metaontic-media-mcp',
  dsh: 'dsh-metaontic-media',
}
const sha512 = (file) => createHash('sha512').update(readFileSync(file)).digest()
const paths = { mcp: artifactPaths.mcp, dsh: artifactPaths.dsh }

function checkArtifact(name) {
  const record = manifest.artifacts[name]
  assert(record, '发布清单缺少 ' + name)
  const digest = sha512(paths[name])
  assert.equal(digest.toString('hex'), record.sha512, name + ' tgz 与发布清单哈希不一致')
  assert.equal('sha512-' + digest.toString('base64'), record.integrity)
  assert.equal(record.verifyStatus, 'passed', name + ' 尚未通过本地归档验证')
  return record
}

async function remoteVersion(name) {
  const url = new URL(encodeURIComponent(packages[name]) + '/' + projectVersion, registry)
  const response = await fetch(url, { headers: { accept: 'application/json' } })
  if (response.status === 404) return null
  assert.equal(response.status, 200, `npm registry 查询失败：HTTP ${response.status}`)
  return response.json()
}

async function publishOne(name) {
  const record = checkArtifact(name)
  const remote = await remoteVersion(name)
  if (remote) {
    assert.equal(remote.dist?.integrity, record.integrity, '远程版本已存在但 integrity 不匹配，停止发布')
    record.publishStatus = 'published'
    record.registryStatus = 'integrity-verified'
    writeReleaseManifest(manifest)
    return
  }
  const result = spawnSync('npm', [
    'publish', paths[name], '--access', 'public', '--ignore-scripts', `--registry=${registry}`,
  ], { stdio: 'inherit' })
  if (result.error) throw result.error
  assert.equal(result.status, 0, 'npm publish 请求未成功；先查询远程状态再恢复')
  let published
  for (let attempt = 0; attempt < 12; attempt++) {
    published = await remoteVersion(name)
    if (published) break
    await delay(5000)
  }
  assert(published, 'npm publish 后版本仍不可查询；禁止盲目重复发布')
  assert.equal(published.dist?.integrity, record.integrity, 'npm 远程 integrity 与本地 tgz 不一致')
  record.publishStatus = 'published'
  record.registryStatus = 'integrity-verified'
  writeReleaseManifest(manifest)
}

if (dryRun) {
  for (const name of names) {
    const record = checkArtifact(name)
    console.log(`${packages[name]}@${projectVersion}\n${paths[name]}\n${record.integrity}\nregistry ${registry}`)
  }
  process.exit(0)
}

assert.equal(execFileSync('npm', ['whoami', `--registry=${registry}`], { encoding: 'utf8' }).trim().length > 0, true, 'npm 未登录')
for (const name of names) await publishOne(name)
console.log('npm 官方源发布及 integrity 验证完成。镜像同步需按发布规范单独执行并更新清单。')
