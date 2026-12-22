import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  mkdirSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from 'node:fs'
import { join, resolve } from 'node:path'
import { readProject } from '../version/version-utils.mjs'

const args = process.argv.slice(2)
const index = args.indexOf('--version')
assert(
  index >= 0 && args[index + 1],
  '用法：pnpm repack:workbuddy:connector --version x.y.z',
)
const version = args[index + 1]
assert.match(version, /^\d+\.\d+\.\d{1,2}$/)
const root = process.cwd()
const current = readProject(root).pkg.version
assert.equal(version, current, '本地模板仅允许重打当前发布目录版本')
let remoteVerified = false
try {
  const found = execFileSync(
    'npm',
    [
      'view',
      `metaontic-media-mcp@${version}`,
      'version',
      '--registry=https://registry.npmjs.org/',
    ],
    { encoding: 'utf8' },
  ).trim()
  assert.equal(found, version)
  remoteVerified = true
} catch (error) {
  console.warn(
    'npm 远程版本未验证，产物仅供本地核验，不可提交审核',
    error.status ?? error.code,
  )
}
const dir = join(root, 'releases', version, 'workbuddy', 'revisions')
mkdirSync(dir, { recursive: true })
const used = readdirSync(dir)
  .map((x) => /^r(\d+)$/.exec(x)?.[1])
  .filter(Boolean)
  .map(Number)
let revision = 1
while (used.includes(revision)) revision++
const rev = `r${revision}`
const target = join(dir, rev)
mkdirSync(target)
const zip = join(target, `metaontic-ai-connector-${version}-${rev}.zip`)
execFileSync('pnpm', ['build:workbuddy:connector'], { stdio: 'inherit' })
execFileSync('node', ['scripts/release/artifact.mjs', 'pack', 'workbuddy'], {
  stdio: 'inherit',
  env: { ...process.env, MEDIA_CONNECTOR_ARTIFACT: zip },
})
execFileSync('node', ['scripts/release/artifact.mjs', 'verify', 'workbuddy'], {
  stdio: 'inherit',
  env: { ...process.env, MEDIA_CONNECTOR_ARTIFACT: zip },
})
const data = readFileSync(zip)
const sha256 = createHash('sha256').update(data).digest('hex')
const sha512 = createHash('sha512').update(data).digest('hex')
const manifest = {
  productVersion: version,
  connectorRevision: rev,
  mcpDependencyVersion: version,
  npmRemoteVerified: remoteVerified,
  file: zip,
  size: data.length,
  sha256,
  sha512,
  createdAt: new Date().toISOString(),
}
writeFileSync(
  join(target, 'manifest.json'),
  JSON.stringify(manifest, null, 2) + '\n',
)
writeFileSync(join(target, 'checksums.sha256'), `${sha256}  ${resolve(zip)}\n`)
console.log(JSON.stringify(manifest, null, 2))
