import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  copyFileSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { readProject } from '../version/version-utils.mjs'

const [, , action] = process.argv
assert(['pack', 'verify', 'publish'].includes(action))
const root = resolve(import.meta.dirname, '../..')
const dist = join(root, 'dist/mcp')
const out = join(root, 'releases/mcp')
const version = readProject(root).pkg.version
const filename = 'metaontic-media-mcp-' + version + '.tgz'
const artifact = join(out, filename)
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
    'An MCP server for AI image generation, article illustrations, cover design and visual content creation powered by MetaOntic AI.',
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
  assert.equal(pkg.homepage, 'https://ai.bileego.com/')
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
  mkdirSync(out, { recursive: true })
  for (const entry of readdirSync(out, { withFileTypes: true }))
    if (entry.isFile() && /^metaontic-media-mcp-.*\.tgz$/.test(entry.name))
      rmSync(join(out, entry.name))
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
    if (!dry) copyFileSync(join(temp, filename), artifact)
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
  else {
    verify()
    if (action === 'publish') {
      assert.equal(
        process.env.MEDIA_MCP_APPROVED_SHA512,
        sha(artifact),
        '需要明确批准已验证的 MCP npm 包 SHA-512',
      )
      const published = spawnSync(
        'npm',
        [
          'publish',
          artifact,
          '--ignore-scripts',
          '--registry=https://registry.npmjs.org/',
        ],
        { cwd: temp, env: process.env, stdio: 'inherit' },
      )
      if (published.error) throw published.error
      assert.equal(published.status, 0, 'npm 发布失败')
    }
  }
} finally {
  rmSync(temp, { recursive: true, force: true })
}
