import { test } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
test('解包后 DSH、MCP 和专家内嵌技能和两渠道 Skill 的 CLI 用同一模拟服务生成相同文件和元数据', () => {
  const dir = mkdtempSync(join(tmpdir(), 'metaontic-image-'))
  try {
    execFileSync(
      process.execPath,
      [
        '--import',
        './tests/integration/image-api.mjs',
        'tests/integration/image-entries.mjs',
        dir,
      ],
      {
        env: {
          HOME: dir,
          USERPROFILE: dir,
          PATH: process.env.PATH,
          METAONTIC_API_KEY: randomUUID(),
        },
        timeout: 15000,
      },
    )
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}, 20000)
