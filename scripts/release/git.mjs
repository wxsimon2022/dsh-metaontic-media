import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { relative, join } from 'node:path'
import { format } from 'prettier'
import { workspace, updateVersions } from '../version/version-utils.mjs'
import { atomic, read, save } from './journal.mjs'
import { git, run } from './check.mjs'
import { sha } from './archive.mjs'

export function draft(log, version) {
  const categories = [
    'Added 新增',
    'Changed 调整',
    'Fixed 修复',
    'Deprecated 废弃',
    'Removed 移除',
    'Breaking Changes 不兼容变更',
  ]
  const sections = categories.map(() => [])
  for (const line of log.split('\n').filter(Boolean)) {
    const type = line.split(/[(:!]/)[0]
    const index = /^[^:]+!:|^BREAKING CHANGE/.test(line)
      ? 5
      : ({ feat: 0, fix: 2, deprecate: 3, remove: 4 }[type] ?? 1)
    sections[index].push('- ' + line.replaceAll('<', '&lt;'))
  }
  return (
    '## v' +
    version +
    '\n\n' +
    categories
      .map((c, i) => '### ' + c + '\n\n' + sections[i].join('\n'))
      .join('\n\n')
  )
}
export async function synchronize(state) {
  const { base, targetVersion, fromVersion } = state
  assert.equal(git('rev-parse', 'HEAD'), base)
  const root = process.cwd()
  const files = workspace(root)
  for (const { file, pkg } of files) {
    const path = relative(root, file)
    const original = JSON.parse(git('show', base + ':' + path))
    assert.equal(original.version, fromVersion)
    assert([fromVersion, targetVersion].includes(pkg.version))
    assert.deepEqual(
      { ...pkg, version: fromVersion },
      original,
      '清单存在其他修改 ' + path,
    )
  }
  if (files[0].pkg.version === fromVersion)
    updateVersions(true, root, targetVersion)
  else updateVersions(false, root)
  const last = git(
    'tag',
    '--merged',
    'HEAD',
    '--sort=-version:refname',
    '-l',
    'v*',
  )
    .split('\n')
    .find((t) => /^v\d+\.\d\.\d{1,2}$/.test(t))
  const log = git('log', '--format=%s (%h)', last ? last + '..HEAD' : 'HEAD')
  const previous = git('show', base + ':CHANGELOG.md')
  const text = await format(
    previous.replace(
      /^# .*$/m,
      (title) => title + '\n\n' + draft(log, targetVersion),
    ),
    { parser: 'markdown', singleQuote: true, semi: false },
  )
  const current = readFileSync('CHANGELOG.md', 'utf8')
  assert(current.trim() === previous || current === text, '更新日志有额外修改')
  atomic('CHANGELOG.md', text)
  state.changelog = sha('CHANGELOG.md')
  state.files = Object.fromEntries(
    [...files.map((m) => relative(root, m.file)), 'CHANGELOG.md'].map((f) => [
      f,
      sha(f),
    ]),
  )
}
export function guard(state) {
  for (const [file, hash] of Object.entries(state.files))
    assert.equal(sha(file), hash, '版本准备后文件发生变化 ' + file)
  const head = git('rev-parse', 'HEAD')
  if (state.commit) assert.equal(head, state.commit, 'HEAD 与发布提交不符')
  if (head !== state.base) {
    assert.equal(git('rev-parse', 'HEAD^'), state.base)
    assert.equal(
      git('log', '-1', '--format=%s'),
      'chore(release): v' + state.targetVersion,
    )
    assert(!git('status', '--porcelain'), '版本提交后工作区有变化')
  }
  const changes = git('diff', '--name-only', state.base, '--')
    .split('\n')
    .filter(Boolean)
  assert(
    changes.every((path) => Object.hasOwn(state.files, path)) &&
      !git('ls-files', '--others', '--exclude-standard'),
    '发布中存在无关修改',
  )
  return head
}
export function commit(state, dir) {
  if (guard(state) === state.base) {
    const files = Object.keys(state.files)
    run('git', 'add', '--', ...files)
    run(
      'git',
      'commit',
      '-m',
      'chore(release): v' + state.targetVersion,
      '--',
      ...files,
    )
  }
  state.commit = guard(state)
  assert.notEqual(state.commit, state.base)
  for (const file of ['manifest.json', 'release-manifest.json']) {
    const path = join(dir, file)
    const doc = read(path)
    assert([state.base, state.commit].includes(doc.gitCommit))
    save(path, { ...doc, gitCommit: state.commit, gitDirty: false })
  }
}
export function tag(state) {
  guard(state)
  const label = 'v' + state.targetVersion
  if (!git('tag', '-l', label)) run('git', 'tag', label, state.commit)
  assert.equal(
    git('rev-list', '-1', label),
    state.commit,
    '已有标签指向其他提交',
  )
}
