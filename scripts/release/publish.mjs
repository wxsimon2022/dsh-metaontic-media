import { join } from 'node:path'
import { educationPath, releaseDir } from './paths.mjs'
import { read, locked } from './journal.mjs'
import { validate } from './archive.mjs'
import { guard } from './git.mjs'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { execFileSync, spawnSync } from 'node:child_process'
import { readFileSync, rmSync, existsSync } from 'node:fs'
import { setTimeout as delay } from 'node:timers/promises'
import { artifactPaths, projectVersion } from './paths.mjs'
import { readReleaseManifest, writeReleaseManifest } from './manifest.mjs'

const kind = process.argv[2]
assert(
  ['education', 'mcp', 'dsh', 'npm', 'mirror'].includes(kind),
  '指定 education、mcp、dsh、npm 或 mirror',
)
const dryRun = process.argv.includes('--dry-run')
const manifest = readReleaseManifest()
assert(manifest, '缺少 release-manifest.json，请先执行 release:prepare')
assert.equal(manifest.version, projectVersion)

const registry = 'https://registry.npmjs.org/'
const mirrorNames = (doc) =>
  ['mcp', 'dsh'].filter(
    (k) =>
      doc.artifacts[k]?.stableVersion === projectVersion ||
      (!doc.artifacts[k]?.promotedAt &&
        doc.releaseStatus === 'NPM_VERIFIED' &&
        doc.artifacts[k]?.publishStatus === 'published'),
  )
const names =
  kind === 'npm'
    ? ['mcp', 'dsh']
    : kind === 'mirror'
      ? mirrorNames(manifest)
      : [kind]
const packages = {
  education: 'metaontic-education-mcp',
  mcp: 'metaontic-media-mcp',
  dsh: 'dsh-metaontic-media',
}
const sha512 = (file) =>
  createHash('sha512').update(readFileSync(file)).digest()
const paths = {
  education: educationPath,
  mcp: artifactPaths.mcp,
  dsh: artifactPaths.dsh,
}

function checkArtifact(name) {
  const record = manifest.artifacts[name]
  assert(record, '发布清单缺少 ' + name)
  const digest = sha512(paths[name])
  assert.equal(
    digest.toString('hex'),
    record.sha512,
    name + ' tgz 与发布清单哈希不一致',
  )
  assert.equal('sha512-' + digest.toString('base64'), record.integrity)
  assert.equal(record.verifyStatus, 'passed', name + ' 尚未通过本地归档验证')
  return record
}

async function remoteVersion(name) {
  const url = new URL(
    encodeURIComponent(packages[name]) + '/' + projectVersion,
    registry,
  )
  const response = await fetch(url, { headers: { accept: 'application/json' } })
  if (response.status === 404) return null
  assert.equal(
    response.status,
    200,
    `npm registry 查询失败：HTTP ${response.status}`,
  )
  return response.json()
}

async function publishOne(name) {
  const record = checkArtifact(name)
  const remote = await remoteVersion(name)
  if (remote) {
    assert.equal(
      remote.dist?.integrity,
      record.integrity,
      '远程版本已存在但 integrity 不匹配，停止发布',
    )
    record.publishStatus = 'published'
    record.registryStatus = 'integrity-verified'
    writeReleaseManifest(manifest)
    return
  }
  const file = join('dist', name, record.artifactName)
  assert.equal(sha512(file).toString('hex'), record.sha512)
  const result = spawnSync(
    'npm',
    [
      'publish',
      file,
      '--tag',
      'next',
      '--access',
      'public',
      '--ignore-scripts',
      `--registry=${registry}`,
    ],
    { stdio: 'inherit' },
  )
  if (result.error) throw result.error
  assert.equal(result.status, 0, 'npm publish 请求未成功；先查询远程状态再恢复')
  record.publishStatus = 'submitted'
  writeReleaseManifest(manifest)
  let published
  for (let attempt = 0; attempt < 12; attempt++) {
    published = await remoteVersion(name)
    if (published) break
    await delay(5000)
  }
  assert(published, 'npm publish 后版本仍不可查询；禁止盲目重复发布')
  assert.equal(
    published.dist?.integrity,
    record.integrity,
    'npm 远程 integrity 与本地 tgz 不一致',
  )
  record.publishStatus = 'published'
  record.registryStatus = 'integrity-verified'
  writeReleaseManifest(manifest)
}

async function mirrorDocument(name) {
  const response = await fetch(
    `https://registry.npmmirror.com/${encodeURIComponent(packages[name])}`,
    {
      headers: { accept: 'application/json' },
    },
  )
  if (response.status === 404) return null
  assert.equal(
    response.status,
    200,
    `npmmirror 清单查询失败：HTTP ${response.status}`,
  )
  return response.json()
}

async function mirrorReady(name) {
  const record = manifest.artifacts[name]
  const doc = await mirrorDocument(name)
  if (!doc) return false
  const version = doc.versions?.[projectVersion]
  if (
    !version ||
    !doc.time?.[projectVersion] ||
    version.dist?.integrity !== record.integrity
  )
    return false
  const official = await remoteVersion(name)
  if (
    official?.['dist-tags']?.latest === projectVersion &&
    doc['dist-tags']?.latest !== projectVersion
  )
    return false
  const tarballUrl = version.dist.tarball
  assert(
    typeof tarballUrl === 'string' &&
      new URL(tarballUrl).hostname.endsWith('npmmirror.com'),
    '镜像 tarball 地址不属于 npmmirror',
  )
  const tarballResponse = await fetch(tarballUrl)
  if (!tarballResponse.ok) return false
  const remoteDigest = createHash('sha512')
    .update(Buffer.from(await tarballResponse.arrayBuffer()))
    .digest('hex')
  return remoteDigest === record.sha512
}

async function syncMirror(name) {
  const record = checkArtifact(name)
  assert.equal(
    record.publishStatus,
    'published',
    `${packages[name]} 尚未确认 npm 已发布`,
  )
  for (let attempt = 0; attempt < 30; attempt++) {
    if (record.mirrorTaskId) {
      const taskUrl = `https://registry.npmmirror.com/-/package/${encodeURIComponent(packages[name])}/syncs/${encodeURIComponent(record.mirrorTaskId)}`
      const taskResponse = await fetch(taskUrl, {
        headers: { accept: 'application/json' },
      })
      if (taskResponse.ok) record.mirrorTaskState = await taskResponse.json()
      record.mirrorLastCheckedAt = new Date().toISOString()
      writeReleaseManifest(manifest)
    }
    if (await mirrorReady(name)) {
      record.mirrorStatus = 'integrity-verified'
      record.errorMessage = null
      record.mirrorCheckedAt = new Date().toISOString()
      writeReleaseManifest(manifest)
      console.log(
        `${packages[name]}@${projectVersion}: npmmirror 清单及 tgz integrity 匹配`,
      )
      return
    }
    if (attempt === 0 && !record.mirrorTaskId) {
      const url = `https://registry.npmmirror.com/-/package/${encodeURIComponent(packages[name])}/syncs`
      const response = await fetch(url, {
        method: 'PUT',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json',
        },
        body: JSON.stringify({ syncUpstream: true, skipDependencies: true }),
      })
      assert(response.ok, `npmmirror 同步请求失败：HTTP ${response.status}`)
      const data = await response.json()
      record.mirrorTaskId =
        data.taskId ?? data.task_id ?? data.logId ?? data.id ?? null
      assert(record.mirrorTaskId, 'npmmirror 未返回可记录的任务标识')
      record.mirrorStatus = 'requested'
      record.mirrorRequestedAt = new Date().toISOString()
      writeReleaseManifest(manifest)
    }
    if (attempt < 29) await delay(10000)
  }
  record.mirrorStatus = 'pending'
  record.errorMessage =
    '镜像同步任务已记录，普通清单或 tgz integrity 尚未就绪；可用 release:mirror 重试核验。'
  writeReleaseManifest(manifest)
  throw new Error(record.errorMessage)
}

if (dryRun) {
  for (const name of names) {
    const record = checkArtifact(name)
    console.log(
      `${packages[name]}@${projectVersion}\n${paths[name]}\n${record.integrity}\nregistry ${registry}`,
    )
  }
  process.exit(0)
}

if (kind === 'mirror') {
  assert(names.length, '无已验收稳定版本')
  assert.equal(
    process.env.MEDIA_MIRROR_APPROVED,
    'true',
    '镜像同步需要 MEDIA_MIRROR_APPROVED=true 的明确授权',
  )
  await locked(false, async () => {
    const latest = readReleaseManifest()
    assert.equal(latest?.version, projectVersion)
    assert.deepEqual(mirrorNames(latest), names, '镜像目标已变化，请重新执行')
    Object.assign(manifest, latest)
    // 两个镜像任务独立轮询，同一进程同步更新共享清单；发布锁避免其他进程覆盖状态。
    // 必须等待所有任务完成，即使一个失败也保留另一个的验收结果和 task ID。
    const results = await Promise.allSettled(names.map(syncMirror))
    const errors = results.flatMap((result, index) =>
      result.status === 'rejected'
        ? [`${names[index]}: ${result.reason.message}`]
        : [],
    )
    if (errors.length) throw new Error('镜像仍未全部就绪：' + errors.join('; '))
    if (
      names.every(
        (name) =>
          manifest.artifacts[name].mirrorStatus === 'integrity-verified',
      )
    ) {
      manifest.releaseStatus = 'NPM_AND_MIRRORS_VERIFIED'
      writeReleaseManifest(manifest)
      const taskFile = new URL(
        '../../releases/.release-in-progress.json',
        import.meta.url,
      )
      if (existsSync(taskFile)) rmSync(taskFile)
    }
  })
  process.exit(0)
}

assert(
  process.argv.includes('--sealed') &&
    ['education', 'mcp', 'dsh'].includes(kind),
  '请通过 release:npm 使用已验收归档',
)
const state = read(join(releaseDir, 'release-status.json'))
assert(
  state.commit &&
    state.steps[kind] === 'running' &&
    (kind !== 'dsh' ||
      state.targets?.join() === 'dsh' ||
      state.steps.mcpVerify === 'success'),
)
guard(state)
validate(releaseDir, state)
assert.equal(
  execFileSync('npm', ['whoami', `--registry=${registry}`], {
    encoding: 'utf8',
  }).trim().length > 0,
  true,
  'npm 未登录',
)
for (const name of names) {
  const envName =
    name === 'education'
      ? 'EDUCATION_APPROVED_SHA512'
      : name === 'mcp'
        ? 'MEDIA_MCP_APPROVED_SHA512'
        : 'MEDIA_APPROVED_SHA512'
  assert(
    process.env[envName] === manifest.artifacts[name].sha512,
    `${name} 发布需要 ${envName} 与清单 SHA-512 完全一致`,
  )
}
for (const name of names) await publishOne(name)
manifest.releaseStatus = 'CANDIDATE'
writeReleaseManifest(manifest)
