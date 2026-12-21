import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { resolve, join } from 'node:path'
import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
const require = createRequire(
  new URL('../../apps/workbuddy/package.json', import.meta.url),
)
const { Client } = require('@modelcontextprotocol/sdk/client/index.js')
const {
  StdioClientTransport,
} = require('@modelcontextprotocol/sdk/client/stdio.js')
const dir = resolve(process.argv[2])
const read = (name) => readFileSync(join(dir, name), 'utf8')
const meta = JSON.parse(read('connector-meta.json'))
assert.equal(meta.name, 'MetaOntic')
assert.equal(meta.name_zh, 'MetaOntic')
assert.equal(meta.name_en, 'MetaOntic')
const spec = JSON.parse(read('mcp.json')).mcpServers['metaontic-ai']
assert.deepEqual(spec, {
  type: 'stdio',
  command: 'node',
  runtime: { type: 'node', version: '20' },
  args: ['./mcp.mjs'],
  env: { METAONTIC_API_KEY: '${METAONTIC_API_KEY}' },
})
const version = JSON.parse(read('package.json')).version
const name = 'media_health_check'
for (const key of ['', randomUUID()]) {
  const client = new Client({ name: 'media-test', version })
  const errors = []
  client.onerror = (e) => errors.push(e.name)
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: spec.args,
    cwd: dir,
    env: { METAONTIC_API_KEY: key },
  })
  try {
    await client.connect(transport, { timeout: 5000 })
    assert.equal(client.getServerVersion()?.version, version)
    assert.equal(
      client.getInstructions(),
      readFileSync(
        new URL('../../packages/prompts/src/common.md', import.meta.url),
        'utf8',
      ).trim(),
    )
    const { tools } = await client.listTools()
    assert(tools.some((t) => t.name === name))
    assert(tools.some((t) => t.name === 'media_connection_test'))
    const image = tools.find((t) => t.name === 'image_generate')
    assert(image)
    assert.deepEqual(image.inputSchema.required, ['prompt'])
    assert.deepEqual(Object.keys(image.inputSchema.properties).sort(), [
      'aspectRatio',
      'count',
      'prompt',
      'purpose',
    ])
    if (!key) {
      const missing = await client.callTool({
        name: image.name,
        arguments: { prompt: '检查缺少凭证' },
      })
      assert(missing.isError)
      assert.equal(missing.structuredContent.error.code, 'CONFIG_MISSING')
    }
    const connection = await client.callTool({
      name: 'media_connection_test',
      arguments: {},
    })
    assert.equal(connection.isError, false)
    assert.equal(connection.structuredContent.success, true)
    assert.equal(
      connection.structuredContent.data.code,
      key ? 'NETWORK_ERROR' : 'CONFIG_MISSING',
    )
    const result = await client.callTool({ name, arguments: {} })
    const runtimeStatus = key ? 'ready' : 'unconfigured'
    assert.deepEqual(result.structuredContent, {
      success: true,
      data: {
        platform: 'workbuddy',
        configured: !!key,
        version,
        runtimeStatus,
        status: runtimeStatus,
      },
    })
    assert.deepEqual(
      JSON.parse(result.content[0].text),
      result.structuredContent,
    )
    const bad = await client.callTool({ name, arguments: { extra: true } })
    assert(
      bad.isError && bad.structuredContent.error.code === 'INVALID_ARGUMENT',
    )
    if (key) assert(!JSON.stringify({ tools, result, bad }).includes(key))
    assert.deepEqual(errors, [])
    console.log(
      'MCP initialize/listTools/callTool',
      tools.map((t) => t.name),
      runtimeStatus,
    )
  } finally {
    await client.close()
  }
}
