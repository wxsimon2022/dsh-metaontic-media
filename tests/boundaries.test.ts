import { test, expect } from 'vitest'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
test.each([
  'new XMLHttpRequest()',
  "fetch('/models')",
  "const url='https://ai.bileego.com/v1/tasks'",
  "import '@metaontic/media-sdk'",
  "import 'node:fs'",
  "import '../../sdk/src/index'",
  "import 'dsh-metaontic-media'",
  'process.env.X',
  "if (platform === 'dsh') run()",
  "import '@metaontic/media-prompts'",
  "import '@modelcontextprotocol/sdk'",
  "import './index.js'",
  'import.meta.env.API',
  "import('@metaontic/media-shared/src')",
])('拒绝 %s', (source) => {
  const cwd = mkdtempSync(join(tmpdir(), 'boundary-'))
  try {
    const dir = join(cwd, 'packages/core')
    mkdirSync(join(dir, 'src'), { recursive: true })
    writeFileSync(
      join(dir, 'package.json'),
      JSON.stringify({ name: '@metaontic/media-core' }),
    )
    const file = join(dir, 'src/index.ts')
    const check = () =>
      execFileSync(process.execPath, [resolve('scripts/check.mjs')], {
        cwd,
        stdio: 'pipe',
      })
    writeFileSync(file, 'export const x=1')
    expect(check).not.toThrow()
    writeFileSync(file, source)
    expect(check).toThrow(/index\.ts/)
  } finally {
    rmSync(cwd, { recursive: true, force: true })
  }
})
