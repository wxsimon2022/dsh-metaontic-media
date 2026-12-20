import { test, expect } from 'vitest'
import { execFileSync } from 'node:child_process'
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  rmSync,
  existsSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
test.each(['dsh', 'workbuddy'])('清理 %s 时保留另一端及占位文件', (target) => {
  const cwd = mkdtempSync(join(tmpdir(), 'media-clean-'))
  try {
    const dirs = [
      'dist/dsh',
      'dist/workbuddy',
      'releases/dsh',
      'releases/workbuddy',
    ]
    for (const dir of dirs) {
      mkdirSync(join(cwd, dir), { recursive: true })
      for (const file of ['.gitkeep', 'output'])
        writeFileSync(join(cwd, dir, file), '')
    }
    execFileSync(process.execPath, [resolve('scripts/clean.mjs'), target], {
      cwd,
    })
    for (const dir of dirs) {
      expect(existsSync(join(cwd, dir, '.gitkeep'))).toBe(true)
      expect(existsSync(join(cwd, dir, 'output'))).toBe(
        !dir.endsWith('/' + target),
      )
    }
  } finally {
    rmSync(cwd, { recursive: true, force: true })
  }
})
