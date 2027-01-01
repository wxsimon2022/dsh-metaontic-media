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

export async function verifyRemote(key, dir, state, start = false) {
  const local = validate(dir, state).artifacts[key]
  const record = await remote(names[key], state.targetVersion)
  assert(record, '远程版本不存在 ' + key)
  resolvePublishedArtifact({
    expectedIntegrity: local.integrity,
    remote: record,
  })
  const url = new URL(record.dist.tarball)
  assert.equal(url.origin, 'https://registry.npmjs.org')
  const res = await fetch(url, {
    redirect: 'error',
    signal: AbortSignal.timeout(60000),
  })
  assert(res.ok, '无法下载已发布包')
  assert.equal(
    createHash('sha512')
      .update(new Uint8Array(await res.arrayBuffer()))
      .digest('hex'),
    local.sha512,
    '远程 tgz 与验收归档不符',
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
