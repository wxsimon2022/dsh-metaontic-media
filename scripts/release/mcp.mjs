import { checkNpmPage } from './npm-page.mjs'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  lstatSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { readProject } from '../version/version-utils.mjs'
import { artifactPaths, writeOnce } from './paths.mjs'

const [, , action] = process.argv
if (action === 'publish') {
  const { release } = await import('./release.mjs')
  await release('mcp', process.argv.slice(3))
  process.exit(0)
}
assert(['pack', 'verify'].includes(action))
const root = resolve(import.meta.dirname, '../..')
const dist = join(root, 'dist/mcp')
const version = readProject(root).pkg.version
const filename = 'metaontic-media-mcp-' + version + '.tgz'
const artifact = artifactPaths.mcp
const files = ['README.md', 'index.js', 'package.json']
const temp = mkdtempSync(join(tmpdir(), 'metaontic-mcp-release-'))
const run = (command, args, cwd = temp, env = process.env) =>
  execFileSync(command, args, {
    cwd,
    env,
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
  })
const npm = (args, cwd) =>
  run(
    'npm',
    [
      ...args,
      '--ignore-scripts',
      '--no-audit',
      '--no-fund',
      '--cache',
      join(temp, 'cache'),
    ],
    cwd,
  )
const sha = (path) =>
  createHash('sha512').update(readFileSync(path)).digest('hex')

function checkDist() {
  assert.deepEqual(readdirSync(dist).sort(), files, 'MCP 发布目录文件集异常')
  const pkg = JSON.parse(readFileSync(join(dist, 'package.json'), 'utf8'))
  assert.equal(pkg.name, 'metaontic-media-mcp')
  assert.equal(pkg.version, version)
  assert.equal(
    pkg.description,
    'MetaOntic MCP server for Seedream image generation and editing, illustrated articles and Seedance text-to-video and image-to-video. 支持图片创作、图文排版和短视频生成。',
  )
  for (const keyword of [
    'mcp',
    'mcp-server',
    'model-context-protocol',
    'metaontic-ai',
    'image-generation',
    'text-to-image',
    'article-illustration',
  ])
    assert(
      pkg.keywords.includes(keyword),
      'MCP npm keyword missing: ' + keyword,
    )
  assert.deepEqual(pkg.bin, { 'metaontic-media-mcp': './index.js' })
  assert.deepEqual(pkg.files, ['index.js', 'README.md'])
  assert.equal(pkg.engines.node, '>=22')
  checkNpmPage(pkg, readFileSync(join(dist, 'README.md'), 'utf8'))
  assert.equal(
    pkg.repository.url,
    'https://github.com/wxsimon2022/dsh-metaontic-media.git',
  )
  assert(Array.isArray(pkg.keywords) && pkg.keywords.includes('mcp-server'))
  assert.equal(pkg.license, 'UNLICENSED')
  assert.deepEqual(pkg.publishConfig, { access: 'public' })
  assert.equal(statSync(join(dist, 'index.js')).mode & 0o111, 0o111)
  const entry = readFileSync(join(dist, 'index.js'), 'utf8')
  assert(entry.startsWith('#!/usr/bin/env node\n'))
  assert(
    !/workspace:|@metaontic\/media-(?:core|sdk|contracts|shared|tools)|\/Users\/|\.\.\/apps\/|\.\.\/packages\/|-----BEGIN .*PRIVATE KEY-----/.test(
      entry,
    ),
    'MCP npm 包包含内部依赖、本机路径或敏感凭证',
  )
}

function pack() {
  for (const dry of [true, false]) {
    const result = JSON.parse(
      npm(
        [
          'pack',
          '--json',
          '--offline',
          '--pack-destination',
          temp,
          ...(dry ? ['--dry-run'] : []),
        ],
        dist,
      ),
    )[0]
    assert.equal(result.filename, filename)
    assert.deepEqual(result.files.map(({ path }) => path).sort(), files)
    if (!dry) writeOnce(join(temp, filename), artifact)
    console.log(dry ? 'npm pack --dry-run' : 'npm pack', result.filename)
  }
  console.log(artifact, 'SHA-512', sha(artifact))
}

function verify() {
  assert(
    lstatSync(artifact).isFile(),
    '缺少 MCP npm tgz，请先执行 pnpm pack:mcp',
  )
  const listed = run('tar', ['-tzf', artifact]).trim().split('\n').sort()
  assert.deepEqual(listed, files.map((file) => 'package/' + file).sort())
  for (const file of files) {
    const content = run('tar', ['-xOzf', artifact, 'package/' + file])
    assert.equal(content, readFileSync(join(dist, file), 'utf8'))
  }
  console.log(
    run(
      process.execPath,
      [resolve(root, 'tests/integration/mcp-contract.mjs'), artifact],
      root,
    ),
  )
  const test = run(process.execPath, [
    resolve(root, 'tests/integration/mcp-npx.mjs'),
    artifact,
  ])
  console.log(test.trim())
  console.log('Node.js MCP npm 包验证通过', artifact, 'SHA-512', sha(artifact))
}

try {
  checkDist()
  if (action === 'pack') pack()
  else verify()
} finally {
  rmSync(temp, { recursive: true, force: true })
}
