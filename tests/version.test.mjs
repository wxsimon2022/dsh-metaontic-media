import { test, expect, onTestFinished } from 'vitest'
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'
import { nextVersion } from '../scripts/version/version-utils.mjs'

test.each([
  ['1.0.0', '1.0.1'],
  ['1.0.9', '1.0.10'],
  ['1.0.99', '1.1.0'],
  ['1.8.99', '1.9.0'],
  ['1.9.99', '2.0.0'],
  ['9.9.99', '10.0.0'],
  ['99999999999999999999.9.99', '100000000000000000000.0.0'],
])('%s 递增为 %s', (input, expected) =>
  expect(nextVersion(input)).toBe(expected),
)
test.each([
  '1.0',
  '1.10.0',
  '1.0.100',
  '-1.1.1',
  '01.0.0',
  '1.00.1',
  '0.0.01',
  '1.1.0-beta',
  '1.0.1+build',
  '1.0.1 ',
  null,
  123,
])('拒绝非法版本 %j', (input) => expect(() => nextVersion(input)).toThrow())

function fixture() {
  const cwd = mkdtempSync(join(tmpdir(), 'media-versions-'))
  onTestFinished(() => rmSync(cwd, { recursive: true, force: true }))
  const dirs = [
    '.',
    'apps/dsh',
    'apps/workbuddy',
    'packages/core',
    'packages/extra',
  ]
  const file = (dir) => join(cwd, dir, 'package.json')
  const write = (dir, version) =>
    writeFileSync(file(dir), JSON.stringify({ name: dir, version }))
  for (const dir of dirs) {
    mkdirSync(join(cwd, dir), { recursive: true })
    write(dir, '1.9.99')
  }
  mkdirSync(join(cwd, 'apps/mcp-http'), { recursive: true })
  writeFileSync(
    join(cwd, 'apps/mcp-http/pyproject.toml'),
    '[project]\nname = "metaontic-mcp-http"\nversion = "0.1.0"\n',
  )
  const snapshot = () => dirs.map((dir) => readFileSync(file(dir), 'utf8'))
  const versions = () => snapshot().map((text) => JSON.parse(text).version)
  const run = (op, ...args) =>
    execFileSync(
      process.execPath,
      [resolve('scripts/version/' + op + '-version.mjs'), ...args],
      { cwd, encoding: 'utf8', stdio: 'pipe' },
    )
  return { cwd, run, snapshot, versions, write, file }
}
test('查看、下一版本和一致性检查均只读', () => {
  const { snapshot, run } = fixture()
  const before = snapshot()
  expect(run('show').trim()).toBe('1.9.99')
  expect(run('show', '--next').trim()).toBe('2.0.0')
  expect(run('check')).toContain('1.9.99')
  expect(snapshot()).toEqual(before)
})
test('一次升级所有清单并保留其他字段', () => {
  const { run, versions, snapshot } = fixture()
  const names = () => snapshot().map((text) => JSON.parse(text).name)
  const before = names()
  run('bump')
  expect(versions()).toEqual(Array(5).fill('2.0.0'))
  expect(names()).toEqual(before)
  run('check')
})
test('不一致拒绝升级，同步只使用根版本并且幂等', () => {
  const { run, versions, write, snapshot } = fixture()
  write('apps/dsh', '1.0.0')
  write('packages/extra', '3.0.0')
  const before = snapshot()
  expect(() => run('check')).toThrow(/请执行 pnpm version:sync 同步项目版本。/)
  expect(() => run('bump')).toThrow()
  expect(snapshot()).toEqual(before)
  run('sync')
  expect(versions()).toEqual(Array(5).fill('1.9.99'))
  const synced = snapshot()
  expect(synced[0]).toBe(before[0])
  run('sync')
  expect(snapshot()).toEqual(synced)
})
test.each([undefined, '0.10.1', '1.0.100'])(
  '非法或缺失版本 %s 时不写入',
  (value) => {
    const { run, write, snapshot } = fixture()
    write('packages/extra', value)
    const before = snapshot()
    for (const op of ['check', 'sync', 'bump']) expect(() => run(op)).toThrow()
    expect(snapshot()).toEqual(before)
  },
)
test('文件损坏时保留原始内容', () => {
  const { run, file, snapshot } = fixture()
  writeFileSync(file('apps/workbuddy'), '{')
  const before = snapshot()
  expect(() => run('bump')).toThrow()
  expect(snapshot()).toEqual(before)
})

test('独立 Python 应用不参与统一版本升级', () => {
  const { cwd, run } = fixture()
  const file = join(cwd, 'apps/mcp-http/pyproject.toml')
  const before = readFileSync(file, 'utf8')

  run('check')
  run('bump')

  expect(readFileSync(file, 'utf8')).toBe(before)
})
test('模拟第二个目标替换失败，首个文件按字节回滚', () => {
  const { cwd, snapshot } = fixture()
  const before = snapshot()
  const patch = join(cwd, 'fail.cjs')
  writeFileSync(
    patch,
    `const fs=require('node:fs')
 const rename=fs.renameSync
 let count=0
 fs.renameSync=(...args)=>{
 if(++count===2)throw Error('模拟写入失败')
 return rename(...args)
 }
 require('node:module').syncBuiltinESMExports()`,
  )
  expect(() =>
    execFileSync(
      process.execPath,
      ['--require', patch, resolve('scripts/version/bump-version.mjs')],
      { cwd, stdio: 'pipe' },
    ),
  ).toThrow(/模拟写入失败/)
  expect(snapshot()).toEqual(before)
})
