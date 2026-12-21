import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
  lstatSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { manifest } from '../build/manifest.mjs'

const [, , action, platform] = process.argv
assert(['pack', 'verify', 'publish'].includes(action))
const pkg = manifest(platform)
const dsh = platform === 'dsh'
const dist = resolve(dsh ? 'dist/dsh' : '.preview/workbuddy/dist/connector')
const out = resolve(dsh ? 'releases/dsh' : 'releases/workbuddy/connectors')
const filename = dsh
  ? pkg.name + '-' + pkg.version + '.tgz'
  : 'metaontic-media-connector-' + pkg.version + '.zip'
const artifact = join(out, filename)
const files = (dsh ? [...pkg.files, 'package.json'] : [...pkg.files]).sort()
const temp = mkdtempSync(join(tmpdir(), 'media-package-'))
const run = (cmd, args, cwd = temp) =>
  execFileSync(cmd, args, {
    cwd,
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
const sha = (file) =>
  createHash('sha512').update(readFileSync(file)).digest('hex')

function checkDist() {
  assert.deepEqual(
    readdirSync(dist, { recursive: true })
      .filter((f) => !lstatSync(join(dist, f)).isDirectory())
      .filter((f) => f !== '.gitkeep')
      .sort(),
    files,
  )
  for (const f of files) {
    const path = join(dist, f)
    assert(lstatSync(path).isFile() && lstatSync(path).size > 0)
    const body = readFileSync(path, 'utf8')
    assert(
      !/workspace:|@metaontic\/media-(?:core|sdk|contracts|shared|tools|prompts)|\/Users\/|\.\.\/packages\/|-----BEGIN .*PRIVATE KEY-----/.test(
        body,
      ),
      '检测到开发路径、内部依赖或凭据',
    )
    if (dsh) assert(!/createWorkBuddyApp|apps\/workbuddy/.test(body))
    else assert(!/createDshApp|apps\/dsh/.test(body))
  }
  const read = (f) => readFileSync(join(dist, f), 'utf8')
  const prompt = readFileSync('packages/prompts/src/common.md', 'utf8').trim()
  if (dsh) {
    assert(prompt && read('AGENT.md').includes(prompt))
    assert(read('cordis.patch.yml').includes('name: ' + pkg.name))
    assert(read('client.js').includes('plugins.bundle.config'))
  } else {
    const meta = JSON.parse(read('connector-meta.json'))
    assert(
      meta.version === pkg.version &&
        meta.name === 'MetaOntic AI' &&
        meta.name_zh === 'MetaOntic AI' &&
        meta.name_en === 'MetaOntic AI' &&
        meta.type === 'mcp' &&
        meta.auth_mode === 'token' &&
        meta.source === 'metaontic-ai' &&
        meta.minWorkbuddyVersion === '5.0.0',
    )
    const icon = readFileSync(join(dist, 'icon.png'))
    assert(
      icon.subarray(0, 8).toString('hex') === '89504e470d0a1a0a' &&
        icon.readUInt32BE(16) === 512 &&
        icon.readUInt32BE(20) === 512 &&
        icon.length < 500000,
      'Connector PNG 图标无效',
    )
    const tokenSchema = JSON.parse(read('token-schema.json'))
    const { fields } = tokenSchema
    assert(
      tokenSchema.docUrl === 'https://ai.bileego.com/sign-up?aff=VzYr' &&
        tokenSchema.docLabel === 'MetaOntic AI 官网及获取 API Key' &&
        fields.length === 1 &&
        fields[0].type === 'password' &&
        fields[0].key === 'METAONTIC_API_KEY' &&
        fields[0].required === true &&
        !('defaultValue' in fields[0]),
    )
    const config = JSON.parse(read('mcp.json'))
    assert.deepEqual(Object.keys(config.mcpServers), ['metaontic-ai'])
    assert.deepEqual(config.mcpServers['metaontic-ai'], {
      type: 'stdio',
      command: 'npx',
      args: ['-y', 'metaontic-media-mcp@' + pkg.version],
      timeout: 60000,
      runtime: { type: 'node', version: '22' },
      env: { METAONTIC_API_KEY: '${METAONTIC_API_KEY}' },
    })
  }
  if (dsh)
    assert.deepEqual(
      JSON.parse(readFileSync(join(dist, 'package.json'), 'utf8')),
      pkg,
      '清单已过期，请重新构建',
    )
}

function pack() {
  mkdirSync(out, { recursive: true })
  const oldPackage = dsh
    ? /^dsh-metaontic-media-.*\.tgz$/
    : /^metaontic-media-connector-.*\.zip$/
  for (const entry of readdirSync(out, { withFileTypes: true }))
    if (entry.isFile() && oldPackage.test(entry.name))
      rmSync(join(out, entry.name))
  if (dsh) {
    for (const dry of [true, false]) {
      const [result] = JSON.parse(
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
      )
      assert.equal(result.filename, filename)
      assert.deepEqual(result.files.map((f) => f.path).sort(), files)
      console.log(
        dry ? 'npm pack --dry-run' : 'npm pack',
        result.filename,
        result.files,
      )
    }
  } else {
    run('zip', ['-X', '-q', join(temp, filename), ...files], dist)
  }
  mkdirSync(out, { recursive: true })
  copyFileSync(join(temp, filename), artifact)
  console.log(artifact, sha(artifact))
}

function verify() {
  const archive = join(temp, filename)
  copyFileSync(artifact, archive)
  const entries = run(
    dsh ? 'tar' : 'unzip',
    dsh ? ['-tzf', archive] : ['-Z1', archive],
  )
    .trim()
    .split('\n')
    .sort()
  const prefix = dsh ? 'package/' : ''
  assert.deepEqual(
    entries,
    files.map((f) => prefix + f),
  )
  for (const f of files) {
    const content = run(
      dsh ? 'tar' : 'unzip',
      dsh ? ['-xOzf', archive, prefix + f] : ['-p', archive, f],
    )
    assert(
      content === readFileSync(join(dist, f), 'utf8'),
      '归档内容不一致 ' + f,
    )
  }
  let entry
  if (dsh) {
    writeFileSync(join(temp, 'package.json'), '{"private":true}')
    npm(
      ['install', '--offline', '--no-save', '--package-lock=false', archive],
      temp,
    )
    entry = join(temp, 'node_modules', pkg.name, 'index.js')
    run(process.execPath, [
      '--input-type=module',
      '-e',
      "import {createDshApp} from 'dsh-metaontic-media'; if(typeof createDshApp!=='function')process.exit(1)",
    ])
  } else {
    run('unzip', ['-q', archive])
    const mcpPackage = resolve(
      'releases/mcp/metaontic-media-mcp-' + pkg.version + '.tgz',
    )
    console.log(
      run(process.execPath, [
        resolve('tests/integration/mcp.mjs'),
        temp,
        mcpPackage,
      ]),
    )
    console.log(
      'Connector ZIP 与本地 npx MCP 包验收通过',
      entries,
      'SHA-512',
      sha(archive),
    )
    return archive
  }
  const result = JSON.parse(
    run(process.execPath, [
      resolve('tests/integration/health.mjs'),
      platform,
      entry,
    ]),
  )
  assert.deepEqual(result.health, {
    success: true,
    data: {
      platform,
      version: pkg.version,
      status: 'ready',
      runtimeStatus: 'ready',
      configured: true,
    },
  })
  assert.equal(result.status, 'disposed')
  assert.equal(result.after.error.code, 'RUNTIME_DISPOSED')
  console.log(
    'Node.js 隔离验证通过',
    entries,
    result.health.data,
    'SHA-512',
    sha(archive),
  )
  return archive
}

try {
  checkDist()
  if (action === 'pack') pack()
  else {
    const archive = verify()
    if (action === 'publish') {
      assert(dsh, '仅 DSH 支持 npm 发布')
      assert.equal(
        process.env.MEDIA_APPROVED_SHA512,
        sha(archive),
        '需要明确批准已验证的安装包摘要',
      )
      // 从隔离目录提交同一份已验证的成品，禁止从工作区发布源码。
      execFileSync(
        'npm',
        [
          'publish',
          archive,
          '--ignore-scripts',
          '--registry=https://registry.npmjs.org/',
        ],
        { cwd: temp, stdio: 'inherit' },
      )
    }
  }
} finally {
  rmSync(temp, { recursive: true, force: true })
}
