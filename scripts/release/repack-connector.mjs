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
import { assertReleaseVersion } from '../build/connector-config.mjs'
import { buildConnector } from '../build/connector.mjs'
import { environment, git } from './check.mjs'
import { locked, read } from './journal.mjs'
import { scan, validate } from './archive.mjs'
import {
  checkConnector,
  connectorRevisionsDir,
  revisionNumbers,
  connectorDeliveryPath,
  syncConnectorDelivery,
} from './revisions.mjs'
import {
  resolvePublishedMcp,
  downloadPublishedMcp,
} from './connector-registry.mjs'

const args = process.argv.slice(2).filter((a) => a !== '--')
const options = {}
for (let i = 0; i < args.length; i++) {
  const flag = args[i]
  assert(
    ['--version', '--mcp-version', '--dry-run', '--restore'].includes(flag) &&
      !Object.hasOwn(options, flag),
    '未知或重复参数 ' + flag,
  )
  options[flag] = ['--dry-run', '--restore'].includes(flag)
    ? true
    : assertReleaseVersion(args[++i])
}
assert(options['--version'], '请指定 Connector 自身版本 --version x.y.z')
assert(
  !options['--restore'] || !options['--mcp-version'],
  '历史还原禁止替换 MCP 依赖',
)
const version = options['--version']
const historicalDir = join('releases', version)
const historical = options['--restore']
const sealed = historical
  ? validate(historicalDir, read(join(historicalDir, 'release-status.json')))
  : undefined
if (historical) assert(sealed.artifacts.connector, '缺少历史 Connector 归档')
const override = historical
  ? sealed.mcpDependencyVersion
  : options['--mcp-version']
if (options['--dry-run']) {
  console.log(
    JSON.stringify(
      {
        connectorVersion: version,
        mcpSelector: override ?? 'npm latest（打包时解析并锁定）',
        output: connectorDeliveryPath(version),
        revisions: connectorRevisionsDir(version),
        restore: Boolean(historical),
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
    const record = await resolvePublishedMcp(override)
    const base = connectorRevisionsDir(version)
    mkdirSync(base, { recursive: true })
    const rev = 'r' + ((revisionNumbers(base)[0] ?? 0) + 1)
    const stage = mkdtempSync(join(base, '.staging-'))
    try {
      // 先校验实际下载的 tgz，再用冷缓存 npx 启动已锁定的线上精确版本。
      const archive = resolve(stage, 'mcp.tgz')
      writeFileSync(archive, await downloadPublishedMcp(record))
      execFileSync(
        process.execPath,
        ['tests/integration/mcp-npx.mjs', archive, record.version],
        { stdio: 'inherit' },
      )
      const file = `metaontic-ai-connector-${version}-${rev}.zip`
      const zip = resolve(stage, file)
      const dist = resolve(stage, 'dist')
      if (historical) {
        copyFileSync(
          join(historicalDir, sealed.artifacts.connector.relativePath),
          zip,
        )
      } else {
        buildConnector(dist, {
          connectorVersion: version,
          mcpVersion: record.version,
        })
        for (const action of ['pack', 'verify'])
          execFileSync(
            process.execPath,
            ['scripts/release/artifact.mjs', action, 'workbuddy'],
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
      }
      checkConnector(zip, version, record.version)
      scan(zip)
      const data = readFileSync(zip)
      const digest = (algorithm) =>
        createHash(algorithm).update(data).digest('hex')
      const manifest = {
        productVersion: version,
        connectorVersion: version,
        connectorRevision: rev,
        mcpDependencyVersion: record.version,
        mcpIntegrity: record.integrity,
        mcpRegistry: 'https://registry.npmjs.org/',
        sourceCommit: historical ? sealed.gitCommit : git('rev-parse', 'HEAD'),
        npmRemoteVerified: true,
        protocolVerified: true,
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
      rmSync(archive)
      rmSync(dist, { recursive: true, force: true })
      renameSync(stage, join(base, rev))
      console.log('正式交付包', resolve(syncConnectorDelivery(version)))
      console.log(JSON.stringify(manifest, null, 2), resolve(base, rev, file))
    } finally {
      rmSync(stage, { recursive: true, force: true })
    }
  })
}
