import { setTimeout as delay } from 'node:timers/promises'
import { runCommand } from './pipeline.mjs'
import { createInterface } from 'node:readline/promises'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { mkdirSync } from 'node:fs'
import { remote, names, run, permission } from './check.mjs'
import { resolvePublishedArtifact } from './release-state.mjs'
import { copyExact, validate } from './archive.mjs'
import { read, save } from './journal.mjs'
import { guard } from './git.mjs'

// 标签发布共用一个等待窗口，元数据和 tgz 可能在不同时间可见。
export async function checkPublishedBytes(name, version, local, signal) {
  const record = await remote(name, version, { fresh: Boolean(signal), signal })
  if (!record) return false
  resolvePublishedArtifact({
    expectedIntegrity: local.integrity,
    remote: record,
  })
  const url = new URL(record.dist.tarball)
  assert.equal(url.origin, 'https://registry.npmjs.org')
  const res = await fetch(url, {
    redirect: 'error',
    signal: signal
      ? AbortSignal.any([signal, AbortSignal.timeout(60000)])
      : AbortSignal.timeout(60000),
    cache: 'no-store',
  })
  // 仍检查标准下载地址，确保后续 npx 不会命中尚未过期的 404。
  if (res.status === 404 && signal) return false
  assert(res.ok, '无法下载已发布包 HTTP ' + res.status)
  assert.equal(
    createHash('sha512')
      .update(new Uint8Array(await res.arrayBuffer()))
      .digest('hex'),
    local.sha512,
    '远程 tgz 与验收归档不符',
  )
  return true
}

export async function waitForRegistry(
  name,
  version,
  local,
  { now = () => performance.now(), sleep = delay } = {},
) {
  const timeout = 15 * 60 * 1000
  const end = now() + timeout
  const signal = AbortSignal.timeout(timeout)
  let interval = 5000
  while (now() < end) {
    if (await checkPublishedBytes(name, version, local, signal)) return
    const pause = Math.min(interval, end - now())
    if (pause <= 0) break
    console.log(
      name +
        '@' +
        version +
        ' 等待 npm 同步，' +
        Math.ceil(pause / 1000) +
        ' 秒后复查',
    )
    await sleep(pause)
    interval = Math.min(60000, interval * 2)
  }
  throw Error(
    name + '@' + version + ' 等待 npm 同步超过 15 分钟，请核实后重跑失败作业',
  )
}

export async function verifyRemote(key, dir, state, start = false) {
  const local = validate(dir, state).artifacts[key]
  if (state.gitTag?.startsWith('npm-v'))
    await waitForRegistry(names[key], state.targetVersion, local)
  else
    assert(
      await checkPublishedBytes(names[key], state.targetVersion, local),
      '远程版本不存在 ' + key,
    )
  if (start && key === 'education') {
    const { probeNpx } = await import('./education.mjs')
    await probeNpx(state.targetVersion)
  }
  if (start && key === 'mcp')
    await runCommand([
      process.execPath,
      'tests/integration/mcp-npx.mjs',
      join(dir, local.relativePath),
      state.targetVersion,
    ])
}
export async function publish(key, dir, state) {
  guard(state)
  permission([key])
  const item = validate(dir, state).artifacts[key]
  const existing = await remote(names[key], state.targetVersion)
  const action = resolvePublishedArtifact({
    expectedIntegrity: item.integrity,
    remote: existing,
  })
  if (action === 'already-published') {
    const file = join(dir, 'release-manifest.json')
    const doc = read(file)
    Object.assign(doc.artifacts[key], {
      publishStatus: 'published',
      registryStatus: 'integrity-verified',
    })
    save(file, doc)
    return 'skipped'
  }
  assert(
    !['published', 'submitted'].includes(
      read(join(dir, 'release-manifest.json')).artifacts[key].publishStatus,
    ),
    '已发布版本暂时不可见，停止重复提交',
  )
  const approval =
    key === 'education'
      ? 'EDUCATION_APPROVED_SHA512'
      : key === 'mcp'
        ? 'MEDIA_MCP_APPROVED_SHA512'
        : 'MEDIA_APPROVED_SHA512'
  if (!process.env[approval] && process.stdin.isTTY) {
    const terminal = createInterface({
      input: process.stdin,
      output: process.stdout,
    })
    try {
      console.log(item.artifactName, item.sha512)
      const answer = await terminal.question(
        '核验归档后输入完整 SHA-512 批准发布，直接回车停止 ',
      )
      if (answer.trim() === item.sha512) process.env[approval] = item.sha512
    } finally {
      terminal.close()
    }
  }
  assert(process.env[approval] === item.sha512, '发布需要核准 ' + approval)
  const dest = join('dist', key)
  mkdirSync(dest, { recursive: true })
  copyExact(join(dir, item.relativePath), join(dest, item.artifactName))
  run(process.execPath, 'scripts/release/publish.mjs', key, '--sealed')
}
