import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { relative, dirname, join } from 'node:path'
import { load } from 'js-yaml'
import { workspace, checkVersions } from '../version/version-utils.mjs'

export const registry = 'https://registry.npmjs.org/'
export const names = {
  education: 'metaontic-education-mcp',
  mcp: 'metaontic-media-mcp',
  dsh: 'dsh-metaontic-media',
}
export const output = (cmd, ...args) =>
  execFileSync(cmd, args, { encoding: 'utf8' }).trim()
export const git = (...args) => output('git', ...args)
export function run(cmd, ...args) {
  execFileSync(cmd, args, { stdio: 'inherit' })
}
export function environment() {
  assert.match(process.version, /^v22\./)
  assert.equal(output('pnpm', '-v'), '10.20.0')
  assert(
    ['main', 'master'].includes(git('branch', '--show-current')),
    '仅允许 main 或 master 发布',
  )
}
export function dependencies() {
  checkVersions()
  assert(
    readFileSync('pnpm-lock.yaml').equals(
      readFileSync('node_modules/.pnpm/lock.yaml'),
    ),
    '锁文件与已安装依赖不一致，请执行 pnpm install --frozen-lockfile',
  )
  const lock = load(readFileSync('pnpm-lock.yaml', 'utf8'))
  for (const { file, pkg } of workspace(process.cwd())) {
    const dir = dirname(file)
    const id = relative(process.cwd(), dir).replaceAll('\\', '/') || '.'
    const importer = lock.importers[id]
    assert(importer, '锁文件缺少 ' + id)
    for (const group of [
      'dependencies',
      'devDependencies',
      'optionalDependencies',
    ]) {
      const declared = pkg[group] ?? {}
      const locked = importer[group] ?? {}
      assert.deepEqual(
        Object.fromEntries(
          Object.entries(locked).map(([k, v]) => [k, v.specifier]),
        ),
        declared,
        id + ' ' + group + ' 与锁文件不一致',
      )
      for (const name of Object.keys(declared))
        if (group !== 'optionalDependencies')
          assert(
            existsSync(join(dir, 'node_modules', name, 'package.json')),
            '缺少依赖 ' + name,
          )
    }
  }
}
export async function remote(name, version, { fresh = false, signal } = {}) {
  const url = new URL(registry + name + '/' + version)
  // 避免发布前的 404 被 CDN 缓存到发布后。
  if (fresh) url.searchParams.set('check', String(Date.now()))
  const res = await fetch(url.href, {
    redirect: 'error',
    signal: signal
      ? AbortSignal.any([signal, AbortSignal.timeout(20000)])
      : AbortSignal.timeout(20000),
  })
  if (res.status === 404) return null
  assert(res.ok, '查询 npm 失败 ' + res.status)
  const record = await res.json()
  assert.equal(record.name, name)
  assert.equal(record.version, version)
  return record
}
export function permission(keys = ['mcp', 'dsh']) {
  const npmKeys = keys.filter((key) => Object.hasOwn(names, key))
  if (!npmKeys.length) return
  const flag = '--registry=' + registry
  const user = output('npm', 'whoami', flag)
  assert(user, 'npm 未登录')
  for (const name of npmKeys.map((key) => names[key])) {
    if (name === names.education) {
      // 新包在 npm 还没有 owner 列表。仅允许明确的首次发布。
      try {
        output('npm', 'view', name, 'name', flag)
      } catch (error) {
        if (
          /E404/.test(String(error.stderr)) &&
          process.env.EDUCATION_FIRST_PUBLISH === '1'
        )
          continue
        throw error
      }
    }
    const owners = output('npm', 'owner', 'ls', name, flag)
    assert(
      owners.split('\n').some((line) => line.split(/\s/)[0] === user),
      '请确认 npm 发布权限 ' + name,
    )
  }
}
export async function preflight(version, offline, keys = ['mcp', 'dsh']) {
  environment()
  assert(!git('status', '--porcelain'), 'Git 工作区有改动')
  dependencies()
  assert(!git('tag', '-l', 'v' + version), '标签已存在')
  assert(!existsSync('releases/' + version), '目标归档目录已存在')
  if (!offline) {
    const npmKeys = keys.filter((key) => Object.hasOwn(names, key))
    if (npmKeys.length) {
      permission(npmKeys)
      for (const name of npmKeys.map((key) => names[key]))
        assert(!(await remote(name, version)), name + ' 已发布该版本')
    }
    if (git('remote').split('\n').includes('origin'))
      assert(
        !git('ls-remote', '--tags', 'origin', 'refs/tags/v' + version),
        '远端标签已存在',
      )
  }
}
