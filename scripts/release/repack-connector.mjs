import {
  defaultConnectorId,
  connectorDefinition,
  products,
} from '../build/products.mjs'
import assert from 'node:assert/strict'
import { connectorFile } from './workbuddy-layout.mjs'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { join, resolve } from 'node:path'
import { assertReleaseVersion } from '../build/connector-config.mjs'
import { buildConnector } from '../build/connector.mjs'
import { environment, git } from './check.mjs'
import { locked } from './journal.mjs'
import { scan } from './archive.mjs'
import {
  checkConnector,
  connectorDeliveryDir,
  connectorManifestPath,
  connectorDeliveryPath,
  recordConnectorInRelease,
  writeConnectorDelivery,
} from './revisions.mjs'
import {
  resolveConnectorPublishedMcp,
  downloadPublishedMcp,
} from './connector-registry.mjs'

const args = process.argv.slice(2).filter((a) => a !== '--')
const options = {}
for (let i = 0; i < args.length; i++) {
  const flag = args[i]
  assert(
    ['--version', '--mcp-version', '--dry-run', '--id'].includes(flag) &&
      !Object.hasOwn(options, flag),
    '未知或重复参数 ' + flag,
  )
  if (flag === '--id')
    assert(args[i + 1] && !args[i + 1].startsWith('--'), '--id 缺少值')
  options[flag] =
    flag === '--dry-run'
      ? true
      : flag === '--id'
        ? connectorDefinition(args[++i]).id
        : assertReleaseVersion(args[++i])
}
assert(options['--version'], '请指定 Connector 自身版本 --version x.y.z')
const id = options['--id'] ?? defaultConnectorId
const version = options['--version']
const override = options['--mcp-version']
const pins = [...products.experts.values()]
  .filter(
    (expert) => expert.connectors.includes(id) && expert.workbuddyMcpVersion,
  )
  .map((expert) => expert.workbuddyMcpVersion)
if (options['--dry-run']) {
  console.log(
    JSON.stringify(
      {
        connectorVersion: version,
        mcpSelector:
          override ?? 'npm latest（若落后于专家精确依赖则验证该精确版本）',
        expertPins: pins,
        output: connectorDeliveryPath(version, 'releases', id),
        manifest: connectorManifestPath(version, 'releases', id),
        npmPublish: false,
      },
      null,
      2,
    ),
  )
} else {
  environment()
  assert(!git('status', '--porcelain'), '正式打包要求干净 Git 工作区')
  await locked(false, async () => {
    const record = await resolveConnectorPublishedMcp(override, { pins })
    console.log('已解析官方 npm 精确版本', record.version, record.selectedVia)
    const dir = connectorDeliveryDir(version, 'releases', id)
    mkdirSync(dir, { recursive: true })
    const stage = mkdtempSync(join(dir, '.staging-'))
    try {
      // 先校验实际下载的 tgz，再用冷缓存 npx 启动已锁定的线上精确版本。
      const archive = resolve(stage, 'mcp.tgz')
      writeFileSync(archive, await downloadPublishedMcp(record))
      for (const flags of [['--published-archive'], []])
        execFileSync(
          process.execPath,
          ['tests/integration/mcp-npx.mjs', archive, record.version, ...flags],
          { stdio: 'inherit' },
        )
      const file = connectorFile(id, version)
      const zip = resolve(stage, file)
      const dist = resolve(stage, 'dist')
      buildConnector(dist, {
        connectorVersion: version,
        mcpVersion: record.version,
        id,
      })
      for (const action of ['pack', 'verify'])
        execFileSync(
          process.execPath,
          ['scripts/release/artifact.mjs', action, 'workbuddy', '--id=' + id],
          {
            stdio: 'inherit',
            env: {
              ...process.env,
              MEDIA_CONNECTOR_VERSION: version,
              MEDIA_CONNECTOR_MCP_VERSION: record.version,
              MEDIA_CONNECTOR_DIST: dist,
              MEDIA_CONNECTOR_ARTIFACT: zip,
              MEDIA_CONNECTOR_VERIFY_ARTIFACT: zip,
            },
          },
        )
      checkConnector(zip, version, record.version, id)
      scan(zip)
      const data = readFileSync(zip)
      const digest = (algorithm) =>
        createHash(algorithm).update(data).digest('hex')
      const manifest = {
        productVersion: version,
        connectorVersion: version,
        mcpDependencyVersion: record.version,
        mcpIntegrity: record.integrity,
        mcpSelection: record.selectedVia,
        mcpRegistry: 'https://registry.npmjs.org/',
        sourceCommit: git('rev-parse', 'HEAD'),
        npmRemoteVerified: true,
        protocolVerified: true,
        reviewStatus: 'not-submitted',
        file,
        size: data.length,
        sha256: digest('sha256'),
        sha512: digest('sha512'),
        createdAt: new Date().toISOString(),
      }
      rmSync(archive)
      rmSync(dist, { recursive: true, force: true })
      const output = writeConnectorDelivery({ version, zip, manifest, id })
      recordConnectorInRelease(version, manifest, 'releases', id)
      if (id === defaultConnectorId)
        rmSync(join(dir, `metaontic-ai-${version}.zip`), { force: true })
      console.log('正式交付包', resolve(output))
      console.log(JSON.stringify(manifest, null, 2), resolve(output))
    } finally {
      rmSync(stage, { recursive: true, force: true })
    }
  })
}
