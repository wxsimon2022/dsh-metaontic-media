import assert from 'node:assert/strict'
import { existsSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { nextVersion, readProject } from '../version/version-utils.mjs'
import { environment, git, preflight, run } from './check.mjs'
import {
  pending,
  locked,
  newState,
  executeSteps,
  save,
  stages,
  read,
} from './journal.mjs'
import { seal, validate } from './archive.mjs'
import { synchronize, guard, commit, tag } from './git.mjs'
import { publish, verifyRemote } from './registry.mjs'

const goals = {
  prepare: 'manifest',
  build: 'manifest',
  all: 'handoff',
  npm: 'dshVerify',
  mcp: 'mcpVerify',
  dsh: 'dshVerify',
  tag: 'handoff',
}
const done = (status) => ['success', 'skipped'].includes(status)
export async function release(command, args) {
  assert(
    Object.hasOwn(goals, command) || ['check', 'resume'].includes(command),
    '未知发布指令',
  )
  const dry = args.includes('--dry-run')
  const offline = args.includes('--offline')
  const resume = command === 'resume' || args.includes('--resume')
  assert(!offline || command === 'check', '离线模式仅适用于 release:check')
  const rest = args.filter(
    (a) => !['--dry-run', '--resume', '--offline', '--'].includes(a),
  )
  if (rest[0] === '--version') {
    rest.shift()
    assert.equal(rest.length, 1)
  }
  assert(rest.length <= 1, '只允许一个目标版本')
  const change = rest[0]?.replace(/^--version=/, '') ?? 'patch'
  const current = readProject().pkg.version
  const prior = pending()
  const target =
    prior?.targetVersion ??
    (command === 'build' ? current : nextVersion(current, change))
  if (prior && rest.length)
    assert.equal(
      nextVersion(prior.fromVersion, change),
      target,
      '恢复不能更换版本',
    )
  const goal = command === 'resume' ? prior?.goal : goals[command]
  if (dry) {
    console.log(
      JSON.stringify(
        {
          action: command === 'prepare' ? 'prepare-only' : command,
          currentVersion: current,
          targetVersion: target,
          resumeAvailable: !!prior,
          artifacts:
            prior && done(prior.steps.manifest)
              ? read(join('releases', target, 'manifest.json')).artifacts
              : undefined,
          wouldRun:
            command === 'build' && !prior
              ? ['pack:all']
              : command === 'check'
                ? ['preflight', 'verify:source', 'build']
                : stages
                    .slice(0, stages.indexOf(goal) + 1)
                    .filter((s) => !done(prior?.steps[s])),
          npmPublish: false,
          mirrorSync: false,
        },
        null,
        2,
      ),
    )
    return
  }
  if (command === 'build' && !prior) {
    environment()
    assert(
      !existsSync(join('releases', target, 'manifest.json')),
      '本版本已封存',
    )
    return locked(false, () => run('pnpm', 'pack:all'))
  }
  if (command === 'check') {
    assert(!prior, '存在未完成任务，请使用 release:resume')
    await preflight(target, offline)
    run('pnpm', 'verify:source')
    run('pnpm', 'build')
    console.log(offline ? '离线检查通过，未连接 npm' : '发布前检查通过')
    return
  }
  if (!prior && resume && existsSync('releases/.publish-lock')) {
    return locked(true, () => console.log('已清理中断的预检锁，无待恢复版本'))
  }
  if (!prior)
    assert(
      !resume && ['prepare', 'all'].includes(command),
      '请先执行 release:prepare',
    )
  if (prior && !resume && ['prepare', 'all'].includes(command))
    throw Error('存在未完成任务，请使用 release:resume')
  await locked(resume, async () => {
    const state = pending()
    assert.equal(
      state?.targetVersion,
      prior?.targetVersion,
      '发布状态变化，请重新核对',
    )
    const dir = join('releases', target)
    const persist = (s) =>
      save(join(dir, 'release-status.json'), {
        ...s,
        updatedAt: new Date().toISOString(),
      })
    if (!state) {
      await preflight(target, false)
      mkdirSync(dir)
    }
    const task =
      state ?? newState(target, current, git('rev-parse', 'HEAD'), goal)
    if (!state) {
      task.steps.check = 'success'
      persist(task)
    }
    environment()
    if (command === 'tag')
      assert(done(task.steps.dshVerify), '必须先完成两个 npm 包验收')
    if (command === 'dsh')
      assert(done(task.steps.mcpVerify), '必须先完成 MCP 验收')
    if (['mcp', 'npm', 'dsh'].includes(command))
      assert(done(task.steps.manifest), '发布阶段不得构建，请先恢复准备步骤')
    if (done(task.steps.version)) guard(task)
    if (done(task.steps.manifest)) {
      // 提交已创建但清单写入被中断时，只允许认领同一版本提交。
      if (!done(task.steps.commit) && git('rev-parse', 'HEAD') !== task.base)
        commit(task, dir)
      validate(dir, task)
    }
    for (const key of ['mcp', 'dsh'])
      if (done(task.steps[key])) await verifyRemote(key, dir, task)
    if (command === 'build' && done(task.steps.manifest)) {
      console.log('已封存，复用已验收产物')
      return
    }
    task.goal = goal
    const checked = (fn) => () => {
      guard(task)
      return fn()
    }
    await executeSteps(
      task,
      {
        check: () => preflight(target, false),
        version: () => synchronize(task),
        test: checked(() => run('pnpm', 'verify:source')),
        build: checked(() => run('pnpm', 'pack:all')),
        verify: checked(() => run('pnpm', 'verify:artifacts')),
        manifest: checked(() => {
          task.checksum = seal(dir, task)
        }),
        commit: () => {
          validate(dir, task)
          commit(task, dir)
        },
        mcp: () => publish('mcp', dir, task),
        mcpVerify: () => verifyRemote('mcp', dir, task, true),
        dsh: () => publish('dsh', dir, task),
        dshVerify: () => verifyRemote('dsh', dir, task),
        tag: () => {
          validate(dir, task)
          tag(task)
        },
        handoff: () => {
          const m = read(join(dir, 'manifest.json'))
          for (const k of ['connector', 'expert'])
            console.log('人工上传', join(dir, m.artifacts[k].relativePath))
          console.log(
            '先审核上架 Connector，确认协议与线上 MCP 一致后再提交 Expert。未推送 Git，未提交市场。',
          )
        },
      },
      persist,
    )
    if (existsSync(join(dir, 'manifest.json'))) validate(dir, task)
    console.log('已完成至', task.goal, dir)
  })
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  await release(process.argv[2], process.argv.slice(3))
