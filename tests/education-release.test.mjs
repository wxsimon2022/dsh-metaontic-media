import { test, expect } from 'vitest'
import {
  connectorFiles,
  verifyZip,
} from '../scripts/release/education-connector.mjs'
import { resolvePublishedMcp } from '../scripts/release/connector-registry.mjs'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'

test('教育连接器独立版本，API Key 授权且只锁定教育 MCP 的 npm 精确版本', async () => {
  const name = 'metaontic-education-mcp'
  const calls = []
  const record = await resolvePublishedMcp(
    undefined,
    async (url) => {
      calls.push(url)
      return Response.json({
        name,
        version: '1.2.3',
        dist: {
          integrity: 'sha512-' + 'A'.repeat(86) + '==',
          tarball: 'https://registry.npmjs.org/' + name + '/archive.tgz',
        },
      })
    },
    name,
  )
  expect(calls.map((x) => x.split('/').at(-1))).toEqual(['latest', '1.2.3'])
  const files = connectorFiles('1.0.0', record.version)
  const meta = JSON.parse(files['connector-meta.json'])
  expect(meta.version).toBe('1.0.0')
  expect(meta.auth_mode).toBe('token')
  expect(JSON.parse(files['token-schema.json']).fields).toMatchObject([
    { key: 'METAONTIC_API_KEY', type: 'password', required: true },
  ])
  expect(JSON.parse(files['mcp.json']).mcpServers[meta.source].env).toEqual({
    METAONTIC_API_KEY: '${METAONTIC_API_KEY}',
    METAONTIC_EDUCATION_AUTH: 'token',
  })
  expect(JSON.parse(files['mcp.json']).mcpServers[meta.source].args).toEqual([
    '-y',
    name + '@1.2.3',
  ])
  expect(() => connectorFiles('1.0.0', 'latest')).toThrow()
  const cwd = mkdtempSync(join(tmpdir(), 'edu-zip-'))
  try {
    for (const [path, data] of Object.entries(files))
      writeFileSync(join(cwd, path), data)
    const zip = join(cwd, 'test.zip')
    execFileSync('zip', ['-q', zip, ...Object.keys(files)], { cwd })
    verifyZip(zip, files)
    expect(() => verifyZip(zip, connectorFiles('1.0.0', '1.2.4'))).toThrow()
    execFileSync('zip', ['-d', zip, 'token-schema.json'])
    expect(() => verifyZip(zip, files)).toThrow()
  } finally {
    rmSync(cwd, { recursive: true, force: true })
  }
})
