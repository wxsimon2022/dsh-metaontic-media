import { createRequire } from 'node:module'
import { mkdtempSync, rmSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { resolve, join } from 'node:path'
import { published, compareContracts } from '../../scripts/release/contract.mjs'
import assert from 'node:assert/strict'
const require = createRequire(resolve('apps/mcp/package.json'))
const { Client } = require('@modelcontextprotocol/sdk/client/index.js')
const {
  StdioClientTransport,
} = require('@modelcontextprotocol/sdk/client/stdio.js')
const path = resolve(process.argv[2])
const cwd = mkdtempSync(join(tmpdir(), 'mcp-released-'))
execFileSync('tar', ['-xzf', path, '-C', cwd])
const c = new Client({ name: 'baseline', version: '1' })
try {
  await c.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [
        '--import',
        resolve('tests/integration/image-api.mjs'),
        'package/index.js',
      ],
      cwd,
      env: { HOME: cwd, USERPROFILE: cwd, METAONTIC_API_KEY: 'mock-test-only' },
    }),
  )
  const tools = (await c.listTools()).tools
  compareContracts(published, tools)
  const results = {}
  async function call(name, args = {}) {
    if (!tools.find((t) => t.name === name)) return
    const res = (await c.callTool({ name, arguments: args })).structuredContent
    assert(res.success, JSON.stringify(res.error))
    const data = res.data
    results[name] = Object.fromEntries(
      Object.entries(data).map(([k, v]) => [
        k,
        Array.isArray(v) ? 'array' : typeof v,
      ]),
    )
    return data
  }
  await call('media_health_check')
  await call('media_connection_test')
  const {
    images: [{ assetId }],
  } = await call('image_generate', { prompt: 'test', aspectRatio: '3:4' })
  const ref = { assetId }

  await call('article_compose', {
    markdown: '正文\n\n<!-- media:one -->',
    images: [{ slot: 'one', alt: 'test', assetId }],
  })
  compareContracts(published, tools, results)
  console.log('历史 MCP 调用和返回字段兼容', published.version)
} finally {
  await c.close()
  rmSync(cwd, { recursive: true, force: true })
}
