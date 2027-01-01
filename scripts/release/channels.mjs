import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { runCommand } from './pipeline.mjs'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { readFileSync, existsSync } from 'node:fs'
import { setTimeout as delay } from 'node:timers/promises'
import { names, registry, permission, remote } from './check.mjs'
import { locked, pending, read, save } from './journal.mjs'
import { verifyRemote } from './registry.mjs'
import { readReleaseManifest, writeReleaseManifest } from './manifest.mjs'
import { assertArtifactIntegrity } from './release-state.mjs'
import { guard } from './git.mjs'

const flag = '--registry=' + registry
const execute = promisify(execFile)
export async function tags(name) {
  const { stdout } = await execute('npm', [
    'view',
    name,
    'dist-tags',
    '--json',
    '--prefer-online',
    flag,
  ])
  return JSON.parse(stdout)
}
const record = 'releases/.channels.json'
export function channelHistory() {
  return existsSync(record) ? read(record) : []
}
export async function moveLatest(key, version, previous, action) {
  const name = names[key]
  const before = (await tags(name)).latest
  assert([previous, version].includes(before), 'latest 已变化，停止更新')
  if (before !== version)
    await runCommand([
      'npm',
      'dist-tag',
      'add',
      name + '@' + version,
      'latest',
      flag,
    ])
  // npm 元数据传播存在延迟，轮询确认标签，避免把已成功提升误判为失败。
  for (let attempt = 0; attempt < 12; attempt++) {
    if ((await tags(name)).latest === version) break
    await delay(5000)
  }
  assert.equal((await tags(name)).latest, version, 'latest 未确认，核实后续发')
  save(record, [
    ...channelHistory(),
    { key, version, previous, action, at: new Date().toISOString() },
  ])
}
export async function promote(key, dir, state) {
  guard(state)
  const version = state.targetVersion
  const name = names[key]
  const before = await tags(name)
  if (before.latest !== version) {
    assert.equal(before.next, version, '候选 next 已变更，禁止自动提升')
    if (before.latest)
      assert(
        before.latest.localeCompare(version, 'en', { numeric: true }) < 0,
        '拒绝隐式回退 latest',
      )
  }
  await verifyRemote(key, dir, state, key === 'mcp' || key === 'education')
  guard(state)
  permission([key])
  const doc = readReleaseManifest()
  const item = doc.artifacts[key]
  const approval =
    key === 'education'
      ? 'EDUCATION_APPROVED_SHA512'
      : key === 'mcp'
        ? 'MEDIA_MCP_APPROVED_SHA512'
        : 'MEDIA_APPROVED_SHA512'
  assert.equal(
    process.env[approval],
    item.sha512,
    '提升前请重新核准 ' + approval,
  )
  await moveLatest(key, version, before.latest, 'promote')
  Object.assign(item, {
    stableVersion: version,
    promotedAt: new Date().toISOString(),
  })
  doc.releaseStatus = (state.targets ?? ['mcp', 'dsh']).every(
    (k) => doc.artifacts[k].stableVersion === version,
  )
    ? 'NPM_VERIFIED'
    : 'PARTIAL'
  writeReleaseManifest(doc)
}
export async function rollback(args) {
  const [key, version, ...flags] = args.filter(
    (a) => a !== '--' && a !== '--version',
  )
  assert(
    ['mcp', 'dsh'].includes(key) && /^\d+\.\d\.\d{1,2}$/.test(version),
    '用法 release:rollback mcp|dsh X.Y.Z --dry-run',
  )
  assert(flags.every((f) => ['--dry-run', '--data-compatible'].includes(f)))
  const dir = join('releases', version)
  const doc = read(join(dir, 'release-manifest.json'))
  const item = doc.artifacts[key]
  assert(
    doc.version === version &&
      item?.publishStatus === 'published' &&
      item.verifyStatus === 'passed' &&
      item.registryStatus === 'integrity-verified' &&
      (item.stableVersion === version ||
        (!doc.artifacts[key].promotedAt &&
          doc.mcpDependencyVersion === version &&
          doc.releaseStatus === 'NPM_VERIFIED')),
    '只允许回退到已验收稳定归档',
  )
  const path = join(dir, item.relativePath)
  assertArtifactIntegrity(item, readFileSync(path))
  const previous = (await tags(names[key])).latest
  assert(
    previous && previous.localeCompare(version, 'en', { numeric: true }) > 0,
    '只能回退至更早版本',
  )
  assert.equal(
    (await remote(names[key], version))?.dist?.integrity,
    item.integrity,
  )
  console.log('当前 latest', previous, '影响所有跟随 latest 的新进程')
  console.log(
    '回退计划',
    names[key],
    version,
    '核对历史客户端可读取偏好、素材清单和文章版本。保留用户文件，切换后重启服务。',
    item.sha512,
  )
  if (flags.includes('--dry-run')) return
  assert(
    flags.includes('--data-compatible') &&
      process.env.MEDIA_ROLLBACK_APPROVED_SHA512 === item.sha512,
    '需先验证数据兼容并核准归档',
  )
  await locked(false, async () => {
    assert(!pending(), '存在未完成的发布')
    permission([key])
    const current = (await tags(names[key])).latest
    assert.equal(current, previous)
    assert(
      current && current.localeCompare(version, 'en', { numeric: true }) > 0,
      '只能回退至更早版本',
    )
    assert.equal(
      (await remote(names[key], version))?.dist?.integrity,
      item.integrity,
    )
    await moveLatest(key, version, current, 'rollback')
  })
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  await rollback(process.argv.slice(2))
