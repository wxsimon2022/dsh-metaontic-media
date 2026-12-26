import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { test, expect } from 'vitest'
import { nextVersion } from '../scripts/version/version-utils.mjs'
import { writeOnce } from '../scripts/release/paths.mjs'
import {
  PACK_SCRIPTS,
  VERIFY_SCRIPTS,
  isFullTargets,
  parseTargets,
} from '../scripts/release/targets.mjs'

test.each([
  ['1.0.8', '1.0.9'],
  ['1.0.99', '1.1.0'],
  ['1.9.99', '2.0.0'],
  ['9.9.99', '10.0.0'],
])('版本进位 %s -> %s', (current, expected) => {
  expect(nextVersion(current)).toBe(expected)
})

test('发版目标只接受明确模块，并保持规范顺序', () => {
  expect(parseTargets('expert')).toEqual(['expert'])
  expect(parseTargets('expert,mcp')).toEqual(['mcp', 'expert'])
  expect(parseTargets('all')).toEqual([
    'mcp',
    'dsh',
    'connector',
    'expert',
    'expert:image-designer',
    'expert:lesson-planner',
    'expert:metaontic-english',
  ])
  expect(isFullTargets(parseTargets('all'))).toBe(true)
  expect(isFullTargets(parseTargets('expert'))).toBe(false)
  expect(PACK_SCRIPTS.expert).toBe('pack:workbuddy:expert')
  expect(VERIFY_SCRIPTS.expert).toBe('verify:workbuddy:expert')
})

test.each(['', 'unknown', 'expert,expert', 'expert,', 'all,mcp'])(
  '拒绝非法发版目标 %j',
  (value) => expect(() => parseTargets(value)).toThrow(),
)

test('release prepare dry-run 只预览，不改版本或创建归档', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'release-dry-run-'))
  try {
    writeFileSync(join(cwd, 'package.json'), '{"version":"1.0.6"}\n')
    const output = execFileSync(
      process.execPath,
      [resolve('scripts/release/prepare.mjs'), '--dry-run', '--targets=all'],
      { cwd, encoding: 'utf8' },
    )
    expect(JSON.parse(output)).toMatchObject({
      action: 'prepare-only',
      currentVersion: '1.0.6',
      targetVersion: '1.0.7',
      targets: [
        'mcp',
        'dsh',
        'connector',
        'expert',
        'expert:image-designer',
        'expert:lesson-planner',
        'expert:metaontic-english',
      ],
      artifactTargets: [
        'mcp',
        'dsh',
        'connector',
        'expert',
        'expert:image-designer',
        'expert:lesson-planner',
        'expert:metaontic-english',
      ],
      packCommands: ['pack:all'],
      verifyCommands: ['verify:artifacts'],
      npmPublish: false,
      mirrorSync: false,
    })
    expect(readFileSync(join(cwd, 'package.json'), 'utf8')).toContain('1.0.6')
  } finally {
    rmSync(cwd, { recursive: true, force: true })
  }
})

test('release prepare 未指定目标模块时拒绝全量打包', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'release-target-required-'))
  try {
    writeFileSync(join(cwd, 'package.json'), '{"version":"1.0.6"}\n')
    const result = spawnSync(
      process.execPath,
      [resolve('scripts/release/prepare.mjs'), '--dry-run'],
      { cwd, encoding: 'utf8' },
    )
    expect(result.status).not.toBe(0)
    expect(result.stderr).toContain('--targets')
    expect(readFileSync(join(cwd, 'package.json'), 'utf8')).toContain('1.0.6')
  } finally {
    rmSync(cwd, { recursive: true, force: true })
  }
})

test('release prepare --targets=expert 只预览 Expert 的构建与验证', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'release-expert-target-'))
  try {
    writeFileSync(join(cwd, 'package.json'), '{"version":"1.0.6"}\n')
    const output = execFileSync(
      process.execPath,
      [resolve('scripts/release/prepare.mjs'), '--dry-run', '--targets=expert'],
      { cwd, encoding: 'utf8' },
    )
    expect(JSON.parse(output)).toMatchObject({
      action: 'prepare-only',
      targetVersion: '1.0.7',
      targets: ['expert'],
      artifactTargets: ['expert'],
      packCommands: ['pack:workbuddy:expert'],
      verifyCommands: ['verify:workbuddy:expert'],
    })
  } finally {
    rmSync(cwd, { recursive: true, force: true })
  }
})

test('release build --targets=expert 只执行 Expert 打包命令', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'release-build-target-'))
  try {
    writeFileSync(join(cwd, 'package.json'), '{"version":"1.0.6"}\n')
    const output = execFileSync(
      process.execPath,
      [
        resolve('scripts/release/release.mjs'),
        'build',
        '--dry-run',
        '--targets=expert',
      ],
      { cwd, encoding: 'utf8' },
    )
    expect(JSON.parse(output)).toMatchObject({
      action: 'build',
      targetVersion: '1.0.6',
      targets: ['expert'],
      artifactTargets: ['expert'],
      packCommands: ['pack:workbuddy:expert'],
      wouldRun: ['pack:workbuddy:expert'],
    })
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

test('保持四类正式产物，WorkBuddy 技能不再有独立发布脚本', () => {
  const root = JSON.parse(readFileSync('package.json', 'utf8'))
  expect(root.private).toBe(true)
  expect(root.scripts).toMatchObject({
    'pack:all': expect.any(String),
    'pack:workbuddy:expert': expect.stringContaining('build:workbuddy:expert'),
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

test('组合目标 dry-run 只安排一次目标流水线，预检不隐式执行构建', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'release-combined-target-'))
  try {
    writeFileSync(join(cwd, 'package.json'), '{"version":"1.0.6"}\n')
    const prepare = (cmd, ...args) =>
      JSON.parse(
        execFileSync(
          process.execPath,
          [resolve('scripts/release/release.mjs'), cmd, '--dry-run', ...args],
          { cwd, encoding: 'utf8' },
        ),
      )
    expect(prepare('prepare', '--targets=expert:image-designer')).toMatchObject(
      {
        targets: ['expert:image-designer'],
        packCommands: ['pack:targets --targets=expert:image-designer'],
        verifyCommands: ['verify:targets --targets=expert:image-designer'],
      },
    )
    expect(prepare('prepare', '--targets=mcp,expert')).toMatchObject({
      targets: ['mcp', 'expert'],
      packCommands: ['pack:targets --targets=mcp,expert'],
      verifyCommands: ['verify:targets --targets=mcp,expert'],
    })
    expect(
      prepare('check', '--preflight-only', '--targets=expert'),
    ).toMatchObject({
      targets: ['expert'],
      wouldRun: ['preflight'],
      npmPublish: false,
    })
    expect(prepare('check', '--offline').wouldRun).toEqual([
      'preflight',
      'verify:source',
      'build',
    ])
  } finally {
    rmSync(cwd, { recursive: true, force: true })
  }
})
