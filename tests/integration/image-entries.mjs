import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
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
  const path = result.data.images[0].path
  assert.equal(resolve(path, '..'), join(root, '.metaontic-media', 'images'))
  assert.deepEqual(readFileSync(path), png)
  assert(!JSON.stringify(result).includes(key))
  assert.deepEqual(result.data, {
    images: [
      {
        path,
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
  'releases/dsh/dsh-metaontic-media-' + version + '.tgz',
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
for (const prefix of [
  'metaontic-creator',
  'metaontic-media',
  'metaontic-media-skill',
  'metaontic-media-connector',
]) {
  const dir = join(root, prefix)
  mkdirSync(dir)
  execFileSync('unzip', [
    '-q',
    (prefix.endsWith('connector')
      ? 'releases/workbuddy/connectors/'
      : prefix === 'metaontic-media'
        ? 'releases/skillhub/'
        : prefix === 'metaontic-creator'
          ? 'releases/workbuddy/experts/'
          : 'releases/workbuddy/') +
      (prefix === 'metaontic-creator' ? 'metaontic-media' : prefix) +
      '-' +
      version +
      '.zip',
    '-d',
    dir,
  ])
  if (prefix.endsWith('connector')) {
    const mcpPackage = resolve(
      'releases/mcp/metaontic-media-mcp-' + version + '.tgz',
    )
    const client = new Client({ name: 'image-test', version })
    const transport = new StdioClientTransport({
      command: 'npx',
      args: [
        '-y',
        '--offline',
        '--package=' + mcpPackage,
        'metaontic-media-mcp',
      ],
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
      const tool = (await client.listTools()).tools.find((t) => t.name === name)
      assert.deepEqual(tool.inputSchema, tools.get(name).parameters)
      const reply = await client.callTool({ name, arguments: args })
      assert.deepEqual(
        JSON.parse(reply.content[0].text),
        reply.structuredContent,
      )
      check(reply.structuredContent)
    } finally {
      await client.close()
    }
  } else {
    const cli = (input, secret) =>
      spawnSync(
        process.execPath,
        ['--import', preload, 'scripts/image-generate.mjs'],
        {
          input,
          encoding: 'utf8',
          cwd:
            prefix === 'metaontic-creator'
              ? join(dir, 'skills/metaontic-media')
              : dir,
          env: { ...env, METAONTIC_API_KEY: secret },
          timeout: 5000,
        },
      )
    const good = cli(JSON.stringify(args), key)
    assert.equal(good.status, 0, good.stdout + good.stderr)
    assert.equal(good.stderr, '')
    check(JSON.parse(good.stdout))
    for (const [input, code] of [
      ['{', 'INVALID_ARGUMENT'],
      [JSON.stringify(args), 'CONFIG_MISSING'],
    ]) {
      const failure = cli(input, '')
      assert.equal(failure.status, 1)
      assert.equal(JSON.parse(failure.stdout).error.code, code)
    }
  }
}
