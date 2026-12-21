import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { readFileSync, mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
const require = createRequire(
  new URL('../../apps/mcp/package.json', import.meta.url),
)
const { Client } = require('@modelcontextprotocol/sdk/client/index.js')
const {
  StdioClientTransport,
} = require('@modelcontextprotocol/sdk/client/stdio.js')
const { version } = require('../../package.json')
const root = process.argv[2]
const preload = new URL('image-api.mjs', import.meta.url).href
const name = 'image_generate'
const args = { prompt: '民勤蜜瓜', purpose: 'illustration', aspectRatio: '3:4' }
const key = process.env.METAONTIC_API_KEY
assert(root && key && process.env.HOME === root)
const env = { HOME: root, USERPROFILE: root, METAONTIC_API_KEY: key }
const png = readFileSync('apps/workbuddy/experts/copywriter/assets/expert.png')
function check(result) {
  assert.equal(result.success, true, JSON.stringify(result))
  const image = result.data.images[0]
  assert.match(image.assetId, /^[0-9a-f-]{36}$/)
  assert.equal('path' in image, false)
  assert.deepEqual(
    readFileSync(
      join(root, '.metaontic-media', 'images', image.assetId + '.png'),
    ),
    png,
  )
  assert(!JSON.stringify(result).includes(key))
  assert.deepEqual(result.data, {
    images: [
      {
        assetId: image.assetId,
        bytes: png.length,
        width: 512,
        height: 512,
        mimeType: 'image/png',
      },
    ],
    aspectRatio: '3:4',
    count: 1,
    purpose: 'illustration',
  })
}
execFileSync('tar', [
  '-xzf',
  'releases/' + version + '/dsh/dsh-metaontic-media-' + version + '.tgz',
  '-C',
  root,
])
const dsh = await import(pathToFileURL(join(root, 'package/index.js')).href)
const tools = new Map()
const cleanup = []
await dsh.apply({
  credentials: { resolve: async () => ({ value: key }) },
  effect: (fn) => cleanup.push(fn()),
  webServer: { register: () => () => {} },
  tools: { register: (tool) => tools.set(tool.name, tool) },
})
check(await tools.get(name).execute(args))
for (const stop of cleanup.reverse()) stop()
const dir = join(root, 'connector')
mkdirSync(dir)
execFileSync('unzip', [
  '-q',
  'releases/' +
    version +
    '/workbuddy/connector/metaontic-ai-' +
    version +
    '.zip',
  '-d',
  dir,
])
const mcpPackage = resolve(
  'releases/' + version + '/mcp/metaontic-media-mcp-' + version + '.tgz',
)
const client = new Client({ name: 'image-test', version })
const transport = new StdioClientTransport({
  command: 'npx',
  args: ['-y', '--offline', '--package=' + mcpPackage, 'metaontic-media-mcp'],
  cwd: dir,
  env: { ...env, NODE_OPTIONS: '--import=' + preload },
})
try {
  await client.connect(transport, { timeout: 5000 })
  const connection = await client.callTool({
    name: 'media_connection_test',
    arguments: {},
  })
  assert.equal(connection.structuredContent.data.code, 'SUCCESS')
  const tool = (await client.listTools()).tools.find(
    (item) => item.name === name,
  )
  assert.deepEqual(tool.inputSchema, tools.get(name).parameters)
  const reply = await client.callTool({ name, arguments: args })
  assert.deepEqual(JSON.parse(reply.content[0].text), reply.structuredContent)
  check(reply.structuredContent)
  assert.equal(reply.content.filter((item) => item.type === 'image').length, 1)
  assert.deepEqual(
    Buffer.from(
      reply.content.find((item) => item.type === 'image').data,
      'base64',
    ),
    png,
  )
} finally {
  await client.close()
}
