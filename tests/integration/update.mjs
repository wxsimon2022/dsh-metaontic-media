import { createServer } from 'node:http'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import {
  mkdtempSync,
  readFileSync,
  writeFileSync,
  rmSync,
  mkdirSync,
} from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
const require = createRequire(resolve('apps/mcp/package.json'))
const { Client } = require('@modelcontextprotocol/sdk/client/index.js')
const {
  StdioClientTransport,
} = require('@modelcontextprotocol/sdk/client/stdio.js')
const config = JSON.parse(
  readFileSync('apps/workbuddy/connectors/metaontic-ai/mcp.json'),
).mcpServers['metaontic-ai']
const home = mkdtempSync(join(tmpdir(), 'media-update-'))
const pkg = JSON.parse(readFileSync('dist/mcp/package.json'))
const { name } = pkg
const versions = {},
  files = {}
let latest
const registry = createServer((req, res) => {
  res.setHeader('cache-control', 'public, max-age=3600')
  if (req.url === '/' + name) {
    res.setHeader('content-type', 'application/json')
    res.end(JSON.stringify({ name, versions, 'dist-tags': { latest } }))
  } else if (files[req.url]) res.end(files[req.url])
  else {
    res.statusCode = 404
    res.end()
  }
})
try {
  await new Promise((ok, fail) =>
    registry.once('error', fail).listen(0, '127.0.0.1', ok),
  )
  const url = 'http://127.0.0.1:' + registry.address().port
  const source = readFileSync('apps/mcp/dist/index.js', 'utf8')
  assert(source.includes('__MCP_VERSION__'))
  for (const version of ['1.0.9', '1.0.10']) {
    const cwd = join(home, version)
    mkdirSync(cwd)
    writeFileSync(
      join(cwd, 'package.json'),
      JSON.stringify({ ...pkg, version }),
    )
    writeFileSync(
      join(cwd, 'index.js'),
      source.replaceAll('__MCP_VERSION__', version),
      { mode: 0o755 },
    )
    const path = '/' + version + '.tgz'
    const bytes = readFileSync(
      join(
        cwd,
        execFileSync('npm', ['pack', '--silent', '--ignore-scripts'], {
          cwd,
          encoding: 'utf8',
        }).trim(),
      ),
    )
    files[path] = bytes
    versions[version] = {
      ...pkg,
      version,
      dist: {
        tarball: url + path,
        integrity:
          'sha512-' + createHash('sha512').update(bytes).digest('base64'),
      },
    }
  }
  for (const [i, v] of ['1.0.9', '1.0.10', '1.0.9'].entries()) {
    latest = v
    const cwd = join(home, 'run' + i)
    mkdirSync(cwd)
    const client = new Client({ name: 'upgrade', version: '1' })
    try {
      await client.connect(
        new StdioClientTransport({
          command: config.command,
          args: config.args,
          cwd,
          env: {
            HOME: home,
            USERPROFILE: home,
            PATH: process.env.PATH,
            npm_config_cache: join(home, 'cache'),
            npm_config_registry: url + '/',
            npm_config_fetch_retries: '0',
            METAONTIC_API_KEY: 'mock-only',
          },
        }),
      )
      const call = async (name, args = {}) =>
        (await client.callTool({ name, arguments: args })).structuredContent
          .data
      assert.equal(client.getServerVersion().version, v)
      const health = await call('media_health_check')
      assert.equal(health.version, v)
      assert.equal(health.configured, true)
      assert.equal(health.toolCount, (await client.listTools()).tools.length)
      if (!i)
        await call('media_preferences_set', { imageModel: 'Seedream 5.5' })
      assert.equal(
        (await call('media_preferences_get')).modelName,
        'Seedream 5.5',
      )
      console.log('npx latest', v)
    } finally {
      await client.close()
    }
  }
} finally {
  registry.close()
  rmSync(home, { recursive: true, force: true })
}
