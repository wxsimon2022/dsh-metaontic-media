import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createRequire } from 'node:module'
import {
  educationConnectorId,
  expertDefinition,
  productId,
} from '../build/products.mjs'
import {
  assertReleaseVersion,
  assertTokenSchema,
  officialNpmRegistry,
} from '../build/connector-config.mjs'
import { mcpProbeEnvironment } from './mcp-env.mjs'
import {
  expertDependencies,
  inlineMcpFile,
  inlineExpertMcpConfig,
  pluginFile,
} from '../build/expert.mjs'
import {
  artifactPaths,
  educationPath,
  connectorCandidatePath,
  expertArtifactPath,
  projectVersion,
  root,
} from './paths.mjs'
import { checkConnector } from './revisions.mjs'
import {
  resolvePublishedMcp,
  downloadPublishedMcp,
  McpRegistryError,
} from './connector-registry.mjs'

const require = createRequire(
  new URL('../../apps/mcp/package.json', import.meta.url),
)
const sha512File = (file) =>
  createHash('sha512').update(readFileSync(file)).digest('hex')
const baseline = JSON.parse(
  readFileSync(join(root, 'docs/mcp/tool-contract.json'), 'utf8'),
)

export class PreflightFailure extends Error {
  constructor(code, details) {
    super(code)
    this.code = code
    this.details = details
  }
}

function requireCheck(condition, code) {
  if (!condition) throw new PreflightFailure(code)
}

export function expertDependencyKind(definition) {
  if (definition.connectors.length === 0) return 'host-only'
  return definition.workbuddyMcpVersion ? 'inline' : 'market'
}

export function parsePreflightArgs(argv) {
  const args = argv.filter((arg) => arg !== '--')
  const local = args.includes('--local')
  const connectorFlags = args.filter((arg) =>
    arg.startsWith('--connector-zip='),
  )
  assert(args.filter((arg) => arg === '--local').length <= 1)
  assert(connectorFlags.length <= 1)
  const id = productId(
    args.filter((arg) => arg !== '--local' && !connectorFlags.includes(arg)),
    'expert',
  )
  const definition = expertDefinition(id)
  const connectorZip = connectorFlags[0]?.slice('--connector-zip='.length)
  assert(!connectorFlags.length || connectorZip)
  assert(
    !connectorZip || (!local && expertDependencyKind(definition) === 'market'),
  )
  return { id, local, connectorZip: connectorZip && resolve(connectorZip) }
}

export function readPinnedVersion(server, packageName = 'metaontic-media-mcp') {
  const spec = server?.args?.[1]
  const prefix = packageName + '@'
  const version =
    typeof spec === 'string' && spec.startsWith(prefix)
      ? spec.slice(prefix.length)
      : undefined
  try {
    assertReleaseVersion(version)
    return version
  } catch {
    throw new PreflightFailure('MCP_PIN_INVALID')
  }
}

export { assertTokenSchema }

function readZip(file, name) {
  return JSON.parse(
    execFileSync('unzip', ['-p', file, name], {
      encoding: 'utf8',
      timeout: 15000,
    }),
  )
}

// Preserve all constraints, defaults, enums and required fields. Documentation-only
// changes do not invalidate an otherwise identical input contract.
function contractShape(value) {
  if (Array.isArray(value)) return value.map(contractShape)
  if (value === null || typeof value !== 'object') return value
  const result = {}
  for (const [key, child] of Object.entries(value)) {
    if (['description', 'title', 'examples', '$schema'].includes(key)) continue
    if (
      key === 'properties' ||
      key === 'patternProperties' ||
      key === '$defs' ||
      key === 'definitions'
    ) {
      result[key] = Object.fromEntries(
        Object.entries(child).map(([name, schema]) => [
          name,
          contractShape(schema),
        ]),
      )
    } else if (['required', 'enum', 'default', 'const'].includes(key)) {
      result[key] = child
    } else result[key] = contractShape(child)
  }
  return result
}

export function assertToolContract(tools, required, contract = baseline) {
  const discovered = new Map(tools.map((tool) => [tool.name, tool]))
  requireCheck(discovered.size === tools.length, 'MCP_TOOL_DUPLICATE')
  const missingTools = []
  const schemaMismatches = []
  for (const name of required) {
    if (!discovered.has(name)) {
      missingTools.push(name)
      continue
    }
    const expected = contract.tools.find((tool) => tool.name === name)
    try {
      assert(expected)
      assert.deepEqual(
        contractShape(discovered.get(name).inputSchema),
        contractShape(expected.schema),
      )
    } catch {
      schemaMismatches.push(name)
    }
  }
  // 只输出注册表已知的工具名，不输出不可信的远程 Schema 或凭证。
  if (missingTools.length || schemaMismatches.length)
    throw new PreflightFailure(
      missingTools.length
        ? 'MCP_REQUIRED_TOOL_MISSING'
        : 'MCP_TOOL_SCHEMA_MISMATCH',
      { missingTools, schemaMismatches },
    )
}

export function assertHealth(result, configured, version) {
  const health = result?.structuredContent?.data
  requireCheck(
    result.isError === false &&
      result.structuredContent.success === true &&
      health?.configured === configured &&
      health.version === version &&
      health.status === (configured ? 'ready' : 'unconfigured') &&
      health.storageAvailable === true &&
      health.platform === 'mcp',
    configured ? 'MCP_KEY_INJECTION_FAILED' : 'MCP_UNCONFIGURED_HEALTH_FAILED',
  )
}

export function assertMissingKey(result) {
  requireCheck(
    result?.structuredContent?.data?.code === 'CONFIG_MISSING' &&
      result.structuredContent.data.success === false,
    'MCP_MISSING_KEY_CONTRACT_FAILED',
  )
}

async function probe({
  server,
  launchArgs,
  cwd,
  configured,
  placeholder = false,
  local,
  version,
  requiredTools,
}) {
  const { Client } = require('@modelcontextprotocol/sdk/client/index.js')
  const {
    StdioClientTransport,
  } = require('@modelcontextprotocol/sdk/client/stdio.js')
  const client = new Client({
    name: 'metaontic-expert-preflight',
    version: '1.0.0',
  })
  const transport = new StdioClientTransport({
    command: server.command,
    args: launchArgs,
    cwd,
    stderr: 'ignore',
    env: mcpProbeEnvironment(
      cwd,
      configured
        ? 'test-key-for-env-injection-only'
        : placeholder
          ? server.env.METAONTIC_API_KEY
          : '',
      local,
      server.npmRegistry ?? officialNpmRegistry,
    ),
  })
  try {
    try {
      await client.connect(transport, { timeout: server.timeout })
    } catch {
      throw new PreflightFailure('MCP_START_FAILED')
    }
    const info = client.getServerVersion()
    requireCheck(
      info?.name === 'MetaOntic Media MCP' && info.version === version,
      'MCP_SERVER_VERSION_MISMATCH',
    )
    const tools = []
    const cursors = new Set()
    let cursor
    do {
      let page
      try {
        page = await client.listTools(cursor ? { cursor } : undefined)
      } catch {
        throw new PreflightFailure('MCP_TOOL_DISCOVERY_FAILED')
      }
      tools.push(...page.tools)
      cursor = page.nextCursor
      requireCheck(
        !cursor || (!cursors.has(cursor) && cursors.size < 100),
        'MCP_TOOL_DISCOVERY_FAILED',
      )
      if (cursor) cursors.add(cursor)
    } while (cursor)
    assertToolContract(tools, requiredTools)
    assertHealth(
      await client.callTool({ name: 'media_health_check', arguments: {} }),
      configured,
      version,
    )
    if (!configured) {
      // This is the only connection test: no credentials means no /models request.
      assertMissingKey(
        await client.callTool({ name: 'media_connection_test', arguments: {} }),
      )
    }
  } finally {
    await client.close()
  }
}

export async function runExpertPreflight(
  { id, local = false, connectorZip },
  services = {},
) {
  const definition = expertDefinition(id)
  const registryResolve = services.resolvePublishedMcp ?? resolvePublishedMcp
  const registryDownload = services.downloadPublishedMcp ?? downloadPublishedMcp
  const launchProbe = services.probe ?? probe
  const report = {
    expertId: id,
    connectorId: definition.connectors[0],
    expertVersion: projectVersion,
    mode: local ? 'local-candidate' : 'published',
    dependencyKind: expertDependencyKind(definition),
    status: 'failed',
    checks: [],
    publishedDependencyVerified: false,
    hostStatus: 'not-tested',
    marketStatus: 'not-tested',
    realAccountStatus: 'not-tested',
    reviewReady: false,
  }
  let stage = 'expert-archive'
  let failureCode = 'EXPERT_ARCHIVE_INVALID'
  const pass = () => report.checks.push({ id: stage, status: 'passed' })
  let cwd
  try {
    const zip = expertArtifactPath(id)
    requireCheck(existsSync(zip), 'EXPERT_ARCHIVE_MISSING')
    execFileSync(
      process.execPath,
      [join(root, 'scripts/release/expert.mjs'), 'verify', '--id=' + id],
      {
        cwd: root,
        timeout: 60000,
        stdio: 'ignore',
      },
    )
    report.expertSha512 = sha512File(zip)
    pass()

    stage = 'dependency'
    failureCode = 'DEPENDENCY_CONFIG_INVALID'
    const connectorId = definition.connectors[0]
    const dependencies = readZip(zip, pluginFile).dependencies
    // 仅使用宿主能力时仍完整验收 Expert ZIP，不探测媒体服务或凭证。
    if (report.dependencyKind === 'host-only') {
      requireCheck(connectorZip === undefined, 'UNEXPECTED_CONNECTOR_ARCHIVE')
      assert.deepEqual(dependencies, expertDependencies(definition))
      assert.deepEqual(definition.requiredTools, [])
      assert(!Object.hasOwn(definition, 'workbuddyMcpVersion'))
      pass()
      report.status = 'passed'
      return report
    }
    if (connectorId === educationConnectorId) {
      const { connectorFiles, verifyZip } =
        await import('./education-connector.mjs')
      const { educationName, verifyEducation, probeNpx } =
        await import('./education.mjs')
      assert.deepEqual(dependencies, { connectors: [educationConnectorId] })
      const file = local
        ? join(
            root,
            'dist/workbuddy/connector-candidate',
            connectorId,
            connectorId + '-' + projectVersion + '-candidate.zip',
          )
        : connectorZip
      requireCheck(file && existsSync(file), 'CONNECTOR_ARCHIVE_MISSING')
      const meta = readZip(file, 'connector-meta.json')
      const server = readZip(file, 'mcp.json').mcpServers[connectorId]
      const version = readPinnedVersion(server, educationName)
      if (local) {
        assert.equal(version, projectVersion)
        assert.equal(meta.version, projectVersion)
      }
      verifyZip(file, connectorFiles(meta.version, version))
      report.connectorVersion = meta.version
      report.connectorSha512 = sha512File(file)
      report.declaredMcpVersion = version
      report.npmRegistry = server.npmRegistry
      pass()
      stage = 'npm-package'
      failureCode = 'MCP_PACKAGE_UNAVAILABLE'
      let archive = educationPath
      if (!local) {
        const record = await registryResolve(version, fetch, educationName)
        requireCheck(
          record.version === version,
          'MCP_REGISTRY_VERSION_MISMATCH',
        )
        cwd = await mkdtemp(join(tmpdir(), 'education-preflight-'))
        archive = join(cwd, 'published.tgz')
        await writeFile(archive, await registryDownload(record))
        report.npmIntegrity = record.integrity
      }
      await verifyEducation(archive, version, local)
      if (!local) await probeNpx(version)
      pass()
      report.testedMcpVersion = version
      report.publishedDependencyVerified = !local
      report.status = 'passed'
      return report
    }
    let server
    if (definition.workbuddyMcpVersion) {
      assert.deepEqual(dependencies, { mcpServers: './' + inlineMcpFile })
      const config = readZip(zip, inlineMcpFile)
      server = config.mcpServers[connectorId]
      report.declaredMcpVersion = readPinnedVersion(server)
      assert.deepEqual(config, inlineExpertMcpConfig(definition))
    } else {
      assert.deepEqual(dependencies, { connectors: [connectorId] })
      const file = local ? connectorCandidatePath(connectorId) : connectorZip
      requireCheck(file && existsSync(file), 'CONNECTOR_ARCHIVE_MISSING')
      const meta = readZip(file, 'connector-meta.json')
      server = readZip(file, 'mcp.json').mcpServers[connectorId]
      const version = readPinnedVersion(server)
      assertReleaseVersion(meta.version)
      checkConnector(file, meta.version, version, connectorId)
      assert.equal(meta.auth_mode, 'token')
      assertTokenSchema(readZip(file, 'token-schema.json'))
      if (local) assert.equal(version, projectVersion)
      report.connectorVersion = meta.version
      report.connectorSha512 = sha512File(file)
      report.declaredMcpVersion = version
    }
    report.npmRegistry = server.npmRegistry ?? 'host-default (legacy archive)'
    pass()

    stage = 'npm-package'
    failureCode = 'MCP_PACKAGE_UNAVAILABLE'
    cwd = await mkdtemp(join(tmpdir(), 'expert-preflight-'))
    await writeFile(join(cwd, 'empty.npmrc'), '')
    await writeFile(join(cwd, 'empty-global.npmrc'), '')
    let launchArgs = server.args
    let version = report.declaredMcpVersion
    if (local) {
      version = projectVersion
      requireCheck(existsSync(artifactPaths.mcp), 'MCP_CANDIDATE_MISSING')
      launchArgs = [
        '-y',
        '--offline',
        '--package=' + artifactPaths.mcp,
        'metaontic-media-mcp',
      ]
    } else {
      failureCode = 'MCP_REGISTRY_METADATA_FAILED'
      const record = await registryResolve(version)
      requireCheck(record.version === version, 'MCP_REGISTRY_VERSION_MISMATCH')
      failureCode = 'MCP_DOWNLOAD_OR_INTEGRITY_FAILED'
      const archive = join(cwd, 'published-mcp.tgz')
      await writeFile(archive, await registryDownload(record))
      report.npmIntegrity = record.integrity
      pass()
      // 验证已核对 integrity 的真实发布字节；不是工作区候选或正式 npx
      // 失败后的降级。另用全新缓存验证 ZIP 声明的精确启动命令。
      stage = 'published-tarball-contract'
      failureCode = 'MCP_PROTOCOL_PROBE_FAILED'
      const archiveCwd = join(cwd, 'verified-archive')
      await mkdir(archiveCwd)
      await writeFile(join(archiveCwd, 'empty.npmrc'), '')
      await writeFile(join(archiveCwd, 'empty-global.npmrc'), '')
      await launchProbe({
        server,
        launchArgs: [
          '-y',
          '--offline',
          '--package=' + archive,
          'metaontic-media-mcp',
        ],
        cwd: archiveCwd,
        configured: false,
        local: true,
        version,
        requiredTools: definition.requiredTools,
      })
    }
    pass()

    for (const [configured, placeholder, id] of [
      [false, false, 'no-key-env'],
      [false, true, 'unsubstituted-key-env'],
      [true, false, 'test-key-env'],
    ]) {
      stage = id
      failureCode = 'MCP_PROTOCOL_PROBE_FAILED'
      await launchProbe({
        server,
        launchArgs,
        cwd,
        configured,
        placeholder,
        local,
        version,
        requiredTools: definition.requiredTools,
      })
      pass()
    }
    report.testedMcpVersion = version
    report.publishedDependencyVerified = !local
    report.status = 'passed'
  } catch (error) {
    // Deliberately suppress command output and raw errors: archive metadata and
    // subprocess diagnostics can include values that must not be printed.
    report.checks.push({
      id: stage,
      status: 'failed',
      code:
        error instanceof PreflightFailure || error instanceof McpRegistryError
          ? error.code
          : failureCode,
      ...(error instanceof PreflightFailure && error.details
        ? error.details
        : {}),
    })
  } finally {
    if (cwd) await rm(cwd, { recursive: true, force: true })
  }
  return report
}

export async function runPreflightCli(argv, { legacy = false } = {}) {
  let report
  try {
    report = await runExpertPreflight(parsePreflightArgs(argv))
  } catch {
    report = {
      status: 'failed',
      checks: [
        {
          id: 'arguments',
          status: 'failed',
          code: 'INVALID_PREFLIGHT_ARGUMENTS',
        },
      ],
    }
  }
  console.log(JSON.stringify(report, null, 2))
  if (report.status !== 'passed') process.exitCode = 1
  else if (legacy && report.dependencyKind !== 'host-only')
    console.log('所需工具发现及测试凭证注入通过')
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  await runPreflightCli(process.argv.slice(2))
