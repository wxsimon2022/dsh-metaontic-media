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
  if (start && key === 'mcp')
    run(
      process.execPath,
      'tests/integration/mcp-npx.mjs',
      join(dir, local.relativePath),
      state.targetVersion,
    )
}
export async function publish(key, dir, state) {
  guard(state)
  permission()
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
  assert.notEqual(
    read(join(dir, 'release-manifest.json')).artifacts[key].publishStatus,
    'published',
    '已发布版本暂时不可见，停止重复提交',
  )
  const dest = join('dist', key)
  mkdirSync(dest, { recursive: true })
  copyExact(join(dir, item.relativePath), join(dest, item.artifactName))
  run(process.execPath, 'scripts/release/publish.mjs', key, '--sealed')
}
