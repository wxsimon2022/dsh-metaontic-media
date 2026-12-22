import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { join, resolve } from 'node:path'
import { readProject } from '../version/version-utils.mjs'
import { locked, read } from './journal.mjs'
import { validate } from './archive.mjs'
import { verifyRemote } from './registry.mjs'
import { checkConnector, revisionNumbers } from './revisions.mjs'

const args = process.argv.slice(2)
const version = args[args.indexOf('--version') + 1]
assert(args.includes('--version') && version, '请指定 --version x.y.z')
assert.match(version, /^(0|[1-9]\d*)\.\d\.(0|[1-9]\d?)$/)
const current = readProject().pkg.version
const dir = join('releases', version)

await locked(false, async () => {
  const base = join(dir, 'workbuddy', 'revisions')
  const historical = version !== current
  const state = historical ? read(join(dir, 'release-status.json')) : undefined
  const sealed = historical ? validate(dir, state) : undefined
  if (historical)
    assert(
      sealed.artifacts.connector && state.targetVersion === version,
      '缺少该版本已封存的 Connector',
    )
  mkdirSync(base, { recursive: true })
  const rev = 'r' + ((revisionNumbers(base)[0] ?? 0) + 1)
  const stage = mkdtempSync(join(base, '.staging-'))
  try {
    const file = `metaontic-ai-connector-${version}-${rev}.zip`
    const zip = resolve(stage, file)
    if (historical) {
      // 历史版本只允许恢复不可变归档，不执行历史脚本或使用当前模板。
      copyFileSync(join(dir, sealed.artifacts.connector.relativePath), zip)
    } else {
      execFileSync('pnpm', ['build:workbuddy:connector'], { stdio: 'inherit' })
      for (const action of ['pack', 'verify'])
        execFileSync(
          process.execPath,
          ['scripts/release/artifact.mjs', action, 'workbuddy'],
          {
            stdio: 'inherit',
            env: {
              ...process.env,
              MEDIA_CONNECTOR_ARTIFACT: zip,
              MEDIA_CONNECTOR_VERIFY_ARTIFACT: zip,
            },
          },
        )
    }
    checkConnector(zip, version)
    let verified = false
    try {
      const release = state ?? read(join(dir, 'release-status.json'))
      assert.equal(release.targetVersion, version)
      assert.equal(release.steps.mcpVerify, 'success')
      await verifyRemote('mcp', dir, release, true)
      verified = true
    } catch (error) {
      console.warn(
        '未完成封存记录、远程 npm 完整性及 MCP 协议验证，仅供本地核验',
        error.code ?? error.name,
      )
    }
    const data = readFileSync(zip)
    const digest = (algorithm) =>
      createHash(algorithm).update(data).digest('hex')
    const manifest = {
      productVersion: version,
      connectorRevision: rev,
      mcpDependencyVersion: version,
      npmRemoteVerified: verified,
      protocolVerified: verified,
      file,
      size: data.length,
      sha256: digest('sha256'),
      sha512: digest('sha512'),
      createdAt: new Date().toISOString(),
    }
    writeFileSync(
      join(stage, 'manifest.json'),
      JSON.stringify(manifest, null, 2) + '\n',
    )
    writeFileSync(
      join(stage, 'checksums.sha256'),
      manifest.sha256 + '  ' + file + '\n',
    )
    renameSync(stage, join(base, rev))
    console.log(JSON.stringify(manifest, null, 2), resolve(base, rev, file))
  } finally {
    rmSync(stage, { recursive: true, force: true })
  }
})
