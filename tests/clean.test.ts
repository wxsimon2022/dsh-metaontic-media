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

test.each(['mcp', 'dsh', 'workbuddy', 'education'])(
  '清理 %s 仅影响本端构建产物并保留发布归档',
  (target) => {
    const cwd = mkdtempSync(join(tmpdir(), 'media-clean-'))
    try {
      const dist = `dist/${target}`
      const release =
        'releases/1.0.6/' +
        (target === 'workbuddy' ? 'workbuddy/expert' : target)
      mkdirSync(join(cwd, dist), { recursive: true })
      mkdirSync(join(cwd, release), { recursive: true })
      writeFileSync(join(cwd, dist, '.gitkeep'), '')
      writeFileSync(join(cwd, dist, 'output'), '')
      writeFileSync(join(cwd, release, 'artifact.zip'), 'history')
      for (const other of ['mcp', 'dsh', 'workbuddy', 'education']) {
        if (other === target) continue
        mkdirSync(join(cwd, `dist/${other}`), { recursive: true })
        writeFileSync(join(cwd, `dist/${other}/output`), '')
      }
      execFileSync(process.execPath, [resolve('scripts/clean.mjs'), target], {
        cwd,
      })
      if (target === 'dsh' || target === 'workbuddy')
        expect(existsSync(join(cwd, dist, '.gitkeep'))).toBe(true)
      expect(existsSync(join(cwd, dist, 'output'))).toBe(false)
      expect(existsSync(join(cwd, release, 'artifact.zip'))).toBe(true)
      for (const other of ['mcp', 'dsh', 'workbuddy', 'education'])
        if (other !== target)
          expect(existsSync(join(cwd, `dist/${other}/output`))).toBe(true)
    } finally {
      rmSync(cwd, { recursive: true, force: true })
    }
  },
)

test('全量清理不接触任何 releases 历史', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'media-clean-all-'))
  try {
    mkdirSync(join(cwd, 'releases/1.0.5/dsh'), { recursive: true })
    writeFileSync(join(cwd, 'releases/1.0.5/dsh/old.tgz'), 'history')
    execFileSync(process.execPath, [resolve('scripts/clean.mjs')], { cwd })
    expect(existsSync(join(cwd, 'releases/1.0.5/dsh/old.tgz'))).toBe(true)
  } finally {
    rmSync(cwd, { recursive: true, force: true })
  }
})
