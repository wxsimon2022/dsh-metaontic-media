import { test } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
test('解包后 DSH、MCP 与 Connector 图片能力共享模拟服务', () => {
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
        // 含额外独立 npm MCP 进程重启及取件恢复；只放宽集成测试总预算。
        timeout: 30000,
      },
    )
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}, 35000)
