import { test, expect, vi } from 'vitest'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import {
  mkdirSync,
  writeFileSync,
  mkdtempSync,
  readFileSync,
  rmSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  resolvePublishedMcp,
  downloadPublishedMcp,
} from '../scripts/release/connector-registry.mjs'
import { buildConnector } from '../scripts/build/connector.mjs'
import {
  syncConnectorDelivery,
  connectorRevisionsDir,
  checkConnector,
} from '../scripts/release/revisions.mjs'

const bytes = Buffer.from('verified fixture')
const integrity =
  'sha512-' + createHash('sha512').update(bytes).digest('base64')
const tarball =
  'https://registry.npmjs.org/metaontic-media-mcp/-/metaontic-media-mcp-1.2.3.tgz'
const metadata = {
  name: 'metaontic-media-mcp',
  version: '1.2.3',
  dist: { integrity, tarball },
}
test('npm latest 仅解析一次，后续固定精确版本，独立于 Connector 自身版本', async () => {
  const request = vi.fn(async () => Response.json(metadata))
  const record = await resolvePublishedMcp(undefined, request)
  expect(request.mock.calls.map(([url]) => url)).toEqual([
    'https://registry.npmjs.org/metaontic-media-mcp/latest',
    'https://registry.npmjs.org/metaontic-media-mcp/1.2.3',
  ])
  expect(record).toEqual({ version: '1.2.3', integrity, tarball })
  const dir = mkdtempSync(join(tmpdir(), 'connector-release-'))
  try {
    buildConnector(dir, {
      connectorVersion: '2.0.1',
      mcpVersion: record.version,
    })
    const read = (f) => JSON.parse(readFileSync(join(dir, f), 'utf8'))
    expect(read('connector-meta.json').version).toBe('2.0.1')
    expect(read('mcp.json').mcpServers['metaontic-ai'].args).toEqual([
      '-y',
      'metaontic-media-mcp@1.2.3',
    ])
    expect(read('mcp.json').mcpServers['metaontic-ai'].env).toEqual({
      METAONTIC_API_KEY: '${METAONTIC_API_KEY}',
    })
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
test('显式版本只查询精确版本，不跟随 latest，禁止回退到本地版本', async () => {
  const request = vi.fn(async () => Response.json(metadata))
  await expect(resolvePublishedMcp('1.2.3', request)).resolves.toMatchObject({
    version: '1.2.3',
  })
  expect(request).toHaveBeenCalledTimes(1)
  await expect(resolvePublishedMcp('1.0.7', request)).rejects.toThrow()
  await expect(
    resolvePublishedMcp(
      undefined,
      async () => new Response(null, { status: 404 }),
    ),
  ).rejects.toThrow()
  await expect(
    resolvePublishedMcp(undefined, async () => {
      throw Error('network down')
    }),
  ).rejects.toThrow('network down')
})
test.each([
  { version: 'latest' },
  { version: '1.2.3-beta' },
  { name: 'other-package' },
  { deprecated: 'do not use' },
  { dist: { integrity, tarball: 'https://elsewhere.example/mcp.tgz' } },
  { dist: { integrity: 'invalid', tarball } },
])('拒绝非法或未确认 npm 元数据 %j', async (bad) => {
  await expect(
    resolvePublishedMcp(undefined, async () =>
      Response.json({ ...metadata, ...bad }),
    ),
  ).rejects.toThrow()
})
test('下载字节不匹配则阻止正式打包', async () => {
  const record = { version: '1.2.3', integrity, tarball }
  await expect(
    downloadPublishedMcp(record, async () => new Response(bytes)),
  ).resolves.toEqual(bytes)
  await expect(
    downloadPublishedMcp(record, async () => new Response('different')),
  ).rejects.toThrow(/integrity/)
})
test('正式 Connector dry-run 不查询 npm，不修改项目版本', () => {
  const output = execFileSync(
    process.execPath,
    [
      'scripts/release/repack-connector.mjs',
      '--version',
      '2.0.1',
      '--mcp-version',
      '1.2.3',
      '--dry-run',
    ],
    { encoding: 'utf8' },
  )
  expect(JSON.parse(output)).toMatchObject({
    connectorVersion: '2.0.1',
    mcpSelector: '1.2.3',
    output:
      'releases/2.0.1/workbuddy/connector/metaontic-ai-connector-2.0.1.zip',
    npmPublish: false,
  })
})

test('正式 Connector ZIP 使用独立版本，验证归档内容及错误依赖版本', () => {
  const temp = mkdtempSync(join(tmpdir(), 'connector-zip-'))
  try {
    const dist = join(temp, 'dist')
    const zip = join(temp, 'connector.zip')
    buildConnector(dist, { connectorVersion: '2.0.1', mcpVersion: '1.2.3' })
    const env = {
      ...process.env,
      MEDIA_CONNECTOR_DIST: dist,
      MEDIA_CONNECTOR_VERSION: '2.0.1',
      MEDIA_CONNECTOR_MCP_VERSION: '1.2.3',
      MEDIA_CONNECTOR_ARTIFACT: zip,
      MEDIA_CONNECTOR_VERIFY_ARTIFACT: zip,
    }
    for (const action of ['pack', 'verify'])
      execFileSync(
        process.execPath,
        ['scripts/release/artifact.mjs', action, 'workbuddy'],
        { env, stdio: 'pipe' },
      )
    const base = connectorRevisionsDir('2.0.1', temp)
    const data = readFileSync(zip)
    const revision = join(base, 'r1')
    mkdirSync(revision, { recursive: true })
    const file = 'metaontic-ai-connector-2.0.1-r1.zip'
    writeFileSync(join(revision, file), data)
    writeFileSync(
      join(revision, 'manifest.json'),
      JSON.stringify({
        productVersion: '2.0.1',
        connectorVersion: '2.0.1',
        connectorRevision: 'r1',
        file,
        size: data.length,
        sha256: createHash('sha256').update(data).digest('hex'),
        sha512: createHash('sha512').update(data).digest('hex'),
        mcpDependencyVersion: '1.2.3',
        mcpIntegrity: integrity,
        mcpRegistry: 'https://registry.npmjs.org/',
        npmRemoteVerified: true,
        protocolVerified: true,
      }),
    )
    const output = syncConnectorDelivery('2.0.1', temp)
    expect(output).toBe(
      join(temp, '2.0.1/workbuddy/connector/metaontic-ai-connector-2.0.1.zip'),
    )
    expect(readFileSync(output).equals(data)).toBe(true)
    mkdirSync(join(base, 'r2'))
    expect(() => syncConnectorDelivery('2.0.1', temp)).toThrow(/未通过验收/)
    expect(readFileSync(output).equals(data)).toBe(true)
    expect(() => checkConnector(zip, '2.0.1', '1.2.3')).not.toThrow()
    expect(() => checkConnector(zip, '2.0.1', '2.0.1')).toThrow()
    expect(() => checkConnector(zip, '1.2.3', '1.2.3')).toThrow()
  } finally {
    rmSync(temp, { recursive: true, force: true })
  }
})
