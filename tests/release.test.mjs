import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { test, expect } from 'vitest'
import { nextVersion } from '../scripts/version/version-utils.mjs'
import { writeOnce } from '../scripts/release/paths.mjs'

test.each([
  ['1.0.8', '1.0.9'],
  ['1.0.99', '1.1.0'],
  ['1.9.99', '2.0.0'],
  ['9.9.99', '10.0.0'],
])('版本进位 %s -> %s', (current, expected) => {
  expect(nextVersion(current)).toBe(expected)
})

test('release prepare dry-run 只预览，不改版本或创建归档', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'release-dry-run-'))
  try {
    writeFileSync(join(cwd, 'package.json'), '{"version":"1.0.6"}\n')
    const output = execFileSync(
      process.execPath,
      [resolve('scripts/release/prepare.mjs'), '--dry-run'],
      { cwd, encoding: 'utf8' },
    )
    expect(JSON.parse(output)).toMatchObject({
      action: 'prepare-only',
      currentVersion: '1.0.6',
      targetVersion: '1.0.7',
      npmPublish: false,
      mirrorSync: false,
    })
    expect(readFileSync(join(cwd, 'package.json'), 'utf8')).toContain('1.0.6')
  } finally {
    rmSync(cwd, { recursive: true, force: true })
  }
})

test('发布归档相同字节可幂等复用，已发布文件拒绝覆盖', () => {
  const dir = mkdtempSync(join(tmpdir(), 'release-artifact-'))
  try {
    const source = join(dir, 'source.tgz')
    const target = join(dir, 'artifact.tgz')
    writeFileSync(source, 'known artifact')
    writeOnce(source, target)
    writeOnce(source, target)
    expect(readFileSync(target, 'utf8')).toBe('known artifact')
    writeFileSync(source, 'changed artifact')
    expect(() => writeOnce(source, target, { published: true })).toThrow(
      /拒绝覆盖已发布归档/,
    )
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('只有四个正式产品，WorkBuddy 技能不再有独立发布脚本', () => {
  const root = JSON.parse(readFileSync('package.json', 'utf8'))
  expect(root.private).toBe(true)
  expect(root.scripts).toMatchObject({
    'pack:all': expect.any(String),
    'release:prepare': expect.any(String),
    'release:npm': expect.any(String),
    'release:verify': expect.any(String),
    'release:status': expect.any(String),
  })
  expect(
    Object.keys(root.scripts).filter((name) =>
      /skillhub|workbuddy:skill/.test(name),
    ),
  ).toEqual([])
  for (const file of [
    'apps/mcp/package.json',
    'apps/dsh/package.json',
    'apps/workbuddy/package.json',
  ]) {
    const pkg = JSON.parse(readFileSync(file, 'utf8'))
    expect(pkg.private).toBe(true)
  }
  for (const file of [
    'packages/contracts/package.json',
    'packages/core/package.json',
    'packages/prompts/package.json',
    'packages/sdk/package.json',
    'packages/shared/package.json',
    'packages/tools/package.json',
  ])
    expect(JSON.parse(readFileSync(file, 'utf8')).private).toBe(true)
})
