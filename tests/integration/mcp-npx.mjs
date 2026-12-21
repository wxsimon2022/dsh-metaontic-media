import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const require = createRequire(
  new URL('../../apps/mcp/package.json', import.meta.url),
)
const { Client } = require('@modelcontextprotocol/sdk/client/index.js')
const {
  StdioClientTransport,
} = require('@modelcontextprotocol/sdk/client/stdio.js')
const archive = resolve(process.argv[2])
assert(archive.endsWith('.tgz'), '需要本地 npm tgz')
const cwd = await mkdtemp(join(tmpdir(), 'metaontic-mcp-npx-cwd-'))

async function run(apiKey, configured) {
  const client = new Client({
    name: 'metaontic-mcp-npx-test',
    version: '1.0.0',
  })
  const errors = []
  client.onerror = (error) => errors.push(error.name)
  const transport = new StdioClientTransport({
    command: 'npx',
    args: ['-y', '--offline', '--package=' + archive, 'metaontic-media-mcp'],
    cwd,
    env: {
      ...process.env,
      METAONTIC_API_KEY: apiKey,
      npm_config_cache: join(cwd, '.npm-cache'),
      NPM_CONFIG_CACHE: join(cwd, '.npm-cache'),
      npm_config_offline: 'true',
    },
  })
  try {
    await client.connect(transport, { timeout: 60000 })
    const tools = await client.listTools()
    assert.deepEqual(
      tools.tools.map((tool) => tool.name).sort(),
      JSON.parse(
        process.env.MCP_EXPECTED_TOOLS ??
          '["article_compose","image_generate","media_connection_test","media_health_check"]',
      ),
    )
    const toolMap = new Map(tools.tools.map((tool) => [tool.name, tool]))
    const imageSchema = toolMap.get('image_generate').inputSchema
    assert.equal(imageSchema.properties.prompt.type, 'string')
    assert.deepEqual(imageSchema.required, ['prompt'])
    assert.equal(imageSchema.properties.count.const, 1)
    assert.equal(imageSchema.properties.count.type, 'number')
    assert.deepEqual(imageSchema.properties.aspectRatio.enum, [
      '1:1',
      '4:3',
      '3:2',
      '16:9',
      '3:4',
      '2:3',
      '9:16',
    ])
    if (toolMap.has('article_compose')) {
      const articleSchema = toolMap.get('article_compose').inputSchema
      assert.equal(articleSchema.properties.markdown.type, 'string')
      assert.deepEqual(articleSchema.required, ['markdown', 'images'])
      assert.equal(articleSchema.properties.images.maxItems, 10)
    }
    const health = await client.callTool({
      name: 'media_health_check',
      arguments: {},
    })
    assert.equal(health.isError, false)
    assert.equal(health.structuredContent.success, true)
    assert.equal(health.structuredContent.data.configured, configured)
    assert.equal(
      health.structuredContent.data.platform,
      process.env.MCP_EXPECTED_PLATFORM ?? 'mcp',
    )
    assert.equal(
      health.structuredContent.data.status,
      configured ? 'ready' : 'unconfigured',
    )
    if (!configured) {
      const connection = await client.callTool({
        name: 'media_connection_test',
        arguments: {},
      })
      assert.equal(connection.structuredContent.data.code, 'CONFIG_MISSING')
      const image = await client.callTool({
        name: 'image_generate',
        arguments: { prompt: 'MCP 验证，不应启动付费请求' },
      })
      assert.equal(image.isError, true)
      assert.equal(image.structuredContent.error.code, 'CONFIG_MISSING')
    }
    assert.deepEqual(errors, [])
  } finally {
    await client.close()
  }
}

try {
  await run('', false)
  await run('test-key-for-env-injection-only', true)
  console.log(
    'npx 本地 tgz MCP 验证通过：启动、initialize、tools/list、tools/call、环境变量、无项目 cwd、关闭',
  )
} finally {
  await rm(cwd, { recursive: true, force: true })
}
