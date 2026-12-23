import {
  readFileSync,
  readdirSync,
  lstatSync,
  writeFileSync,
  renameSync,
  rmSync,
} from 'node:fs'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'

function ordinal(version) {
  if (
    typeof version !== 'string' ||
    !/^(0|[1-9]\d*)\.\d\.(0|[1-9]\d?)$/.test(version)
  )
    throw new Error('版本必须为无前导零的 X.Y.Z，Y 为 0–9，Z 为 0–99')
  const [major, minor, patch] = version.split('.').map(BigInt)
  return major * 1000n + minor * 100n + patch
}

export function nextVersion(version, change = 'patch') {
  const current = ordinal(version)
  const total =
    change === 'patch'
      ? current + 1n
      : change === 'minor'
        ? (current / 100n + 1n) * 100n
        : change === 'major'
          ? (current / 1000n + 1n) * 1000n
          : ordinal(change)
  if (total <= current) throw Error('指定版本必须高于当前版本')
  return [total / 1000n, (total / 100n) % 10n, total % 100n].join('.')
}

function readManifest(file) {
  const stat = lstatSync(file)
  if (!stat.isFile()) throw Error(file + ' 不是普通文件')
  const text = readFileSync(file, 'utf8')
  const pkg = JSON.parse(text)
  if (!pkg || !Object.hasOwn(pkg, 'version'))
    throw Error(file + ' 缺少 version')
  try {
    nextVersion(pkg.version)
  } catch (error) {
    throw Error(file + ' ' + error.message)
  }
  return { file, text, pkg, mode: stat.mode }
}

export function readProject(root = process.cwd()) {
  return readManifest(join(root, 'package.json'))
}

export function workspace(root) {
  const manifests = [readProject(root)]
  for (const group of ['apps', 'packages']) {
    const base = join(root, group)
    if (!lstatSync(base).isDirectory()) throw Error(base + ' 不是普通目录')
    const dirs = readdirSync(base, { withFileTypes: true })
    for (const dir of dirs) {
      if (dir.name.startsWith('.') || dir.name === 'node_modules') continue
      if (dir.isSymbolicLink()) throw Error('拒绝符号链接 ' + dir.name)
      // apps/mcp-http 使用独立 uv 管理和自身版本，不参与 TypeScript 统一版本。
      if (group === 'apps' && dir.name === 'mcp-http') continue
      if (dir.isDirectory())
        manifests.push(readManifest(join(base, dir.name, 'package.json')))
    }
  }
  return manifests
}

function consistent([project, ...modules]) {
  const mismatches = modules.filter(
    (m) => m.pkg.version !== project.pkg.version,
  )
  if (mismatches.length)
    throw Error(
      mismatches.map((m) => m.file + ' 版本为 ' + m.pkg.version).join('\n') +
        '\n请执行 pnpm version:sync 同步项目版本。',
    )
}
export function checkVersions(root = process.cwd()) {
  const manifests = workspace(root)
  consistent(manifests)
  console.log(
    '统一版本',
    manifests[0].pkg.version,
    '清单数量',
    manifests.length,
  )
}

export function updateVersions(bump, root = process.cwd(), change = 'patch') {
  const manifests = workspace(root)
  if (bump) consistent(manifests)
  const current = manifests[0].pkg.version
  const version = bump ? nextVersion(current, change) : current
  const changed = manifests.filter((m) => m.pkg.version !== version)
  const staged = []
  const committed = []
  const id = randomUUID()
  try {
    // 同目录暂存，所有文件都准备好后才逐个原子替换。
    for (const m of changed) {
      if (!(m.mode & 0o222)) throw Error(m.file + ' 只读')
      const temp = m.file + '.' + id + '.tmp'
      const backup = m.file + '.' + id + '.bak'
      staged.push({ ...m, temp, backup })
      const opts = { flag: 'wx', mode: m.mode }
      writeFileSync(
        temp,
        JSON.stringify({ ...m.pkg, version }, null, 2) + '\n',
        opts,
      )
      writeFileSync(backup, m.text, opts)
    }
    for (const m of manifests) {
      if (readFileSync(m.file, 'utf8') !== m.text)
        throw Error(m.file + ' 已被其他进程修改')
    }
    for (const m of staged) {
      renameSync(m.temp, m.file)
      committed.push(m)
    }
  } catch (error) {
    const failures = []
    for (const m of committed.reverse()) {
      try {
        renameSync(m.backup, m.file)
      } catch {
        m.recover = true
        failures.push(m.backup)
      }
    }
    if (failures.length)
      throw Error('回滚失败，请使用备份 ' + failures.join(', '), {
        cause: error,
      })
    throw error
  } finally {
    for (const m of staged) {
      rmSync(m.temp, { force: true })
      if (!m.recover) rmSync(m.backup, { force: true })
    }
  }
  console.log('统一版本', version, '更新清单', changed.length)
}
