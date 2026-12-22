import { test, expect } from 'vitest'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  mkdtempSync,
  mkdirSync,
  rmSync,
  writeFileSync,
  readFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { revisionReport } from '../scripts/release/revisions.mjs'
test('按修订号倒序，排除损坏、未验收及错误版本的 ZIP', () => {
  const root = mkdtempSync(join(tmpdir(), 'revision-test-'))
  try {
    for (const n of [2, 4, 10, 11]) {
      const rev = 'r' + n
      const dir = join(root, 'workbuddy/revisions', rev)
      mkdirSync(dir, { recursive: true })
      const zip = join(dir, 'metaontic-ai-connector-1.0.7-' + rev + '.zip')
      const config = readFileSync(
        'apps/workbuddy/connector/mcp.json',
        'utf8',
      ).replace('{{VERSION}}', n === 11 ? '1.0.8' : '1.0.7')
      writeFileSync(join(dir, 'mcp.json'), config)
      writeFileSync(
        join(dir, 'connector-meta.json'),
        JSON.stringify({ source: 'metaontic-ai', version: '1.0.7' }),
      )
      writeFileSync(join(dir, 'icon.png'), 'icon')
      writeFileSync(join(dir, 'token-schema.json'), '{}')
      execFileSync(
        'zip',
        [
          '-q',
          zip,
          'mcp.json',
          'connector-meta.json',
          'token-schema.json',
          'icon.png',
        ],
        { cwd: dir },
      )
      const sha256 = createHash('sha256')
        .update(readFileSync(zip))
        .digest('hex')
      writeFileSync(
        join(dir, 'manifest.json'),
        JSON.stringify({
          connectorRevision: rev,
          productVersion: '1.0.7',
          mcpDependencyVersion: '1.0.7',
          sha256,
          npmRemoteVerified: true,
          protocolVerified: n !== 4,
        }),
      )
      if (n === 10) writeFileSync(zip, 'broken')
    }
    const rows = revisionReport(root, '1.0.7')
    expect(rows.map((r) => r.revision)).toEqual(['r11', 'r10', 'r4', 'r2'])
    expect(rows.filter((r) => r.verified).map((r) => r.revision)).toEqual([
      'r2',
    ])
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
