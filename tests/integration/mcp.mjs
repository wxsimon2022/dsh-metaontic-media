import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import project from '../../package.json' with { type: 'json' }

const { version } = project

const connectorDir = resolve(process.argv[2])
assert(connectorDir)
const read = (file) => readFileSync(resolve(connectorDir, file), 'utf8')
const meta = JSON.parse(read('connector-meta.json'))
assert.equal(meta.name, 'MetaOntic AI')
assert.equal(meta.source, 'metaontic-ai')
const config = JSON.parse(read('mcp.json'))
assert.deepEqual(config.mcpServers['metaontic-ai'], {
  type: 'stdio',
  command: 'npx',
  args: [
    '-y',
    `metaontic-media-mcp@${process.env.METAONTIC_MCP_VERSION ?? version}`,
  ],
  timeout: 60000,
  runtime: { type: 'node', version: '22' },
  npmRegistry: 'https://registry.npmjs.org/',
  env: { METAONTIC_API_KEY: '${METAONTIC_API_KEY}' },
})
const archive = resolve(
  process.argv[3] ??
    'releases/' + version + '/mcp/metaontic-media-mcp-' + version + '.tgz',
)
const test = execFileSync(
  process.execPath,
  [fileURLToPath(new URL('./mcp-npx.mjs', import.meta.url)), archive],
  { encoding: 'utf8', timeout: 120000 },
)
console.log(test.trim())
