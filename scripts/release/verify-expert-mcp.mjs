import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createRequire } from 'node:module'
import { expertDefinition, productId } from '../build/products.mjs'
import { expertArtifactPath, projectVersion } from './paths.mjs'
import {
  resolvePublishedMcp,
  downloadPublishedMcp,
} from './connector-registry.mjs'
import {
  inlineMcpFile,
  inlineExpertMcpConfig,
  pluginFile,
} from '../build/expert.mjs'

const require = createRequire(
  new URL('../../apps/mcp/package.json', import.meta.url),
)
const { Client } = require('@modelcontextprotocol/sdk/client/index.js')
const {
  StdioClientTransport,
} = require('@modelcontextprotocol/sdk/client/stdio.js')

const args = process.argv.slice(2).filter((arg) => arg !== '--')
const local = args.includes('--local')
const id = productId(
  args.filter((arg) => arg !== '--local'),
  'expert',
)
const definition = expertDefinition(id)
assert(definition.workbuddyMcpVersion, '仅适用于内置 MCP 的专家')
const zip = resolve(expertArtifactPath(id))
const read = (path) =>
  JSON.parse(execFileSync('unzip', ['-p', zip, path], { encoding: 'utf8' }))
assert.deepEqual(read(pluginFile).dependencies, {
  mcpServers: './' + inlineMcpFile,
})
const config = read(inlineMcpFile)
assert.deepEqual(config, inlineExpertMcpConfig(definition))
const server = config.mcpServers[definition.connectors[0]]
const cwd = await mkdtemp(join(tmpdir(), 'expert-mcp-'))
try {
  let launchArgs = server.args
  if (local) {
    // CI 只用工作区候选 tgz，完全不依赖市场连接器、联网或真实用户凭证。
    const version = projectVersion
    const archive = resolve(
      'releases',
      version,
      'mcp',
      'metaontic-media-mcp-' + version + '.tgz',
    )
    launchArgs = [
      '-y',
      '--offline',
      '--package=' + archive,
      'metaontic-media-mcp',
    ]
  } else {
    // 提审前按专家 ZIP 实际锁定的已发布版本验真，禁止回退到本地候选。
    const record = await resolvePublishedMcp(definition.workbuddyMcpVersion)
    await writeFile(
      join(cwd, 'verified-mcp.tgz'),
      await downloadPublishedMcp(record),
    )
  }
  const client = new Client({
    name: 'metaontic-expert-mcp-test',
    version: '1.0.0',
  })
  const transport = new StdioClientTransport({
    command: server.command,
    args: launchArgs,
    cwd,
    env: {
      ...process.env,
      HOME: cwd,
      USERPROFILE: cwd,
      METAONTIC_API_KEY: 'test-key-for-env-injection-only',
      npm_config_cache: join(cwd, '.npm-cache'),
      NPM_CONFIG_CACHE: join(cwd, '.npm-cache'),
      npm_config_offline: local ? 'true' : 'false',
      npm_config_ignore_scripts: 'true',
      npm_config_registry: 'https://registry.npmjs.org/',
    },
  })
  try {
    await client.connect(transport, { timeout: server.timeout })
    const info = client.getServerVersion()
    assert.equal(info.name, 'MetaOntic Media MCP')
    if (!local) assert.equal(info.version, definition.workbuddyMcpVersion)
    const tools = new Set(
      (await client.listTools()).tools.map(({ name }) => name),
    )
    for (const name of definition.requiredTools)
      assert(tools.has(name), '内置 MCP 缺少专家所需工具：' + name)
    const health = await client.callTool({
      name: 'media_health_check',
      arguments: {},
    })
    assert.equal(health.isError, false)
    assert.equal(health.structuredContent.data.configured, true)
    assert.equal(health.structuredContent.data.version, info.version)
    console.log(
      (local ? '离线候选（不验证已发布版本）' : 'npm 精确版本') +
        '：专家 ZIP 启动配置、initialize、所需工具发现及测试凭证注入通过',
    )
  } finally {
    await client.close()
  }
} finally {
  await rm(cwd, { recursive: true, force: true })
}
