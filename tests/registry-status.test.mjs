import { test, expect, vi } from 'vitest'
import { createHash } from 'node:crypto'
import {
  registryStatus,
  registryStatusAdvice,
} from '../scripts/release/registry-status.mjs'

const integrity =
  'sha512-' + createHash('sha512').update('fixture').digest('base64')
const version = '1.0.19'
const name = 'metaontic-media-mcp'
const metadata = {
  name,
  'dist-tags': { latest: '1.0.15', next: version },
  versions: { [version]: { name, version, dist: { integrity } } },
}
test('只读报告候选、正式标签和本地清单摘要，不随标签触发发版', async () => {
  const request = vi.fn(async () => Response.json(metadata))
  const row = await registryStatus('mcp', version, integrity, request)
  expect(row).toMatchObject({
    latest: '1.0.15',
    next: version,
    versionStatus: 'next',
    integrityStatus: 'matches-manifest',
  })
  expect(request).toHaveBeenCalledWith(
    'https://registry.npmjs.org/' + name,
    expect.objectContaining({ redirect: 'error' }),
  )
  expect(registryStatusAdvice([row])).toContain('--dry-run')
  const mismatch = await registryStatus('mcp', version, 'another-hash', request)
  expect(mismatch.integrityStatus).toBe('mismatch')
  expect(registryStatusAdvice([mismatch])).toContain('禁止覆盖')
})
test('明确区分未发布、网络未知、已发布但未绑定 latest', async () => {
  expect(
    await registryStatus('mcp', version, null, async () =>
      Response.json({ ...metadata, versions: {} }),
    ),
  ).toMatchObject({ versionStatus: 'not-published' })
  expect(
    await registryStatus(
      'mcp',
      version,
      null,
      async () => new Response('', { status: 503 }),
    ),
  ).toMatchObject({ versionStatus: 'unknown' })
  expect(
    await registryStatus('mcp', version, null, async () => {
      throw Error('network error')
    }),
  ).toMatchObject({ versionStatus: 'unknown' })
  expect(
    await registryStatus('mcp', version, null, async () =>
      Response.json({ ...metadata, 'dist-tags': { latest: '1.0.15' } }),
    ),
  ).toMatchObject({
    versionStatus: 'published',
    integrityStatus: 'no-local-manifest',
  })
  expect(
    await registryStatus('mcp', version, integrity, async () =>
      Response.json({ ...metadata, 'dist-tags': { latest: version } }),
    ),
  ).toMatchObject({
    versionStatus: 'latest',
    integrityStatus: 'matches-manifest',
  })
})
