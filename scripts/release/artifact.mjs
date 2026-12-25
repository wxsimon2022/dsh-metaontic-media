import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  copyFileSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
  lstatSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join, resolve } from 'node:path'
import { manifest } from '../build/manifest.mjs'
import {
  productId,
  connectorSource,
  connectorOutput,
  defaultConnectorId,
} from '../build/products.mjs'
import {
  artifactPaths,
  connectorArtifactPath,
  connectorCandidatePath,
  writeOnce,
} from './paths.mjs'
import { renderConnectorConfig } from '../build/connector-config.mjs'
import { connectorVersions } from '../build/connector.mjs'

const [, , action, platform] = process.argv
if (action === 'publish') {
  assert.equal(platform, 'dsh')
  const { release } = await import('./release.mjs')
  await release('dsh', process.argv.slice(4))
  process.exit(0)
}
assert(['pack', 'verify'].includes(action))
const pkg = manifest(platform)
const dsh = platform === 'dsh'
const id = dsh ? undefined : productId(process.argv.slice(4), 'connector')
const source = dsh ? undefined : connectorSource(id)
const dist = resolve(
  dsh ? 'dist/dsh' : (process.env.MEDIA_CONNECTOR_DIST ?? connectorOutput(id)),
)
const isolatedConnector = !dsh && Boolean(process.env.MEDIA_CONNECTOR_DIST)
if (isolatedConnector)
  assert(
    process.env.MEDIA_CONNECTOR_VERSION &&
      process.env.MEDIA_CONNECTOR_MCP_VERSION &&
      process.env.MEDIA_CONNECTOR_ARTIFACT &&
      process.env.MEDIA_CONNECTOR_VERIFY_ARTIFACT,
    '正式 Connector 独立打包必须显式传入版本及归档路径',
  )
const versions = dsh
  ? undefined
  : connectorVersions(
      isolatedConnector
        ? {
            connectorVersion: process.env.MEDIA_CONNECTOR_VERSION,
            mcpVersion: process.env.MEDIA_CONNECTOR_MCP_VERSION,
          }
        : undefined,
    )
const filename = dsh
  ? pkg.name + '-' + pkg.version + '.tgz'
  : basename(connectorArtifactPath(id))
const artifact = dsh ? artifactPaths.dsh : connectorCandidatePath(id)
const requestedArtifact = process.env.MEDIA_CONNECTOR_ARTIFACT
const verifyArtifact = process.env.MEDIA_CONNECTOR_VERIFY_ARTIFACT
const outputArtifact =
  !dsh && requestedArtifact ? resolve(requestedArtifact) : artifact
const inputArtifact =
  !dsh && verifyArtifact ? resolve(verifyArtifact) : outputArtifact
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
      meta.version === versions.connectorVersion &&
        (id !== defaultConnectorId ||
          (meta.name === 'MetaOntic AI' &&
            meta.name_zh === 'MetaOntic AI' &&
            meta.name_en === 'MetaOntic AI')) &&
        meta.type === 'mcp' &&
        meta.auth_mode === 'token' &&
        meta.source === id &&
        meta.minWorkbuddyVersion === '5.0.0',
    )
    // 展示内容只维护源码中的官方元数据，避免修改文案后校验仍引用旧文案。
    assert.deepEqual(meta, {
      ...JSON.parse(readFileSync(join(source, 'connector-meta.json'), 'utf8')),
      version: versions.connectorVersion,
    })
    assert(meta.description_zh?.trim() && meta.description_en?.trim())
    assert(meta.examples_zh?.length && meta.examples_en?.length)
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
      (id !== defaultConnectorId ||
        (tokenSchema.title === '连接 MetaOntic AI' &&
          tokenSchema.description ===
            '填写 MetaOntic AI API Key，通过上游媒体服务使用 AI 图片、图文及短视频生成能力。实际生成可能产生模型费用。凭证由 WorkBuddy 安全保存。' &&
          tokenSchema.docUrl === 'https://ai.bileego.com/sign-up?aff=SuxW' &&
          tokenSchema.docLabel === 'MetaOntic AI 官网及获取 API Key')) &&
        fields.length === 1 &&
        fields[0].type === 'password' &&
        fields[0].key === 'METAONTIC_API_KEY' &&
        fields[0].required === true &&
        !('defaultValue' in fields[0]),
    )
    assert.deepEqual(
      tokenSchema,
      JSON.parse(readFileSync(join(source, 'token-schema.json'), 'utf8')),
    )
    assert(icon.equals(readFileSync(join(source, 'icon.png'))))
    const config = JSON.parse(read('mcp.json'))
    assert.deepEqual(Object.keys(config.mcpServers), [id])
    assert.deepEqual(config.mcpServers[id], {
      type: 'stdio',
      command: 'npx',
      args: ['-y', `metaontic-media-mcp@${versions.mcpVersion}`],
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
  writeOnce(join(temp, filename), outputArtifact, {
    sealed: dsh || isolatedConnector,
  })
  console.log(outputArtifact, sha(outputArtifact))
}

function verify() {
  const archive = join(temp, filename)
  copyFileSync(inputArtifact, archive)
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
    const content = execFileSync(
      dsh ? 'tar' : 'unzip',
      dsh ? ['-xOzf', archive, prefix + f] : ['-p', archive, f],
      { cwd: temp, maxBuffer: 16 * 1024 * 1024 },
    )
    const source = readFileSync(join(dist, f))
    if (!dsh && f === 'mcp.json') {
      assert.deepEqual(
        JSON.parse(content.toString()),
        JSON.parse(source.toString()),
      )
      continue
    }
    assert(content.equals(source), '归档内容不一致 ' + f)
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
    const expected = JSON.parse(
      renderConnectorConfig(
        readFileSync(join(source, 'mcp.json'), 'utf8'),
        versions.mcpVersion,
        id,
      ),
    )
    const actual = JSON.parse(readFileSync(join(temp, 'mcp.json'), 'utf8'))
    assert.deepEqual(actual, expected)
    console.log(
      'Connector ZIP 独立启动配置验收通过',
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
      toolCount: 26,
      toolContractVersion: 4,
      packageName: 'dsh-metaontic-media',
      latestVersion: null,
      updateAvailable: null,
      versionCheckStatus: 'skipped',
      storageAvailable: true,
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
  else verify()
} finally {
  rmSync(temp, { recursive: true, force: true })
}
