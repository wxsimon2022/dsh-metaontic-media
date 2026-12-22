import { deliveryTargets } from './delivery.mjs'
import { promote } from './channels.mjs'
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
  const targets =
    prior?.targets ??
    (!prior && ['mcp', 'dsh', 'npm'].includes(command)
      ? command === 'npm'
        ? ['mcp', 'dsh']
        : [command]
      : undefined)
  if (prior?.targets && !['resume', 'check', 'build'].includes(command))
    assert.equal(command, prior.command, '独立任务只能恢复原目标')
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
  // 续发沿用历史任务原始产物集合，避免改变已封存归档。
  const artifacts = prior
    ? (prior.artifactTargets ?? prior.targets)
    : deliveryTargets(targets)
  if (dry) {
    console.log(
      JSON.stringify(
        {
          action: command === 'prepare' ? 'prepare-only' : command,
          currentVersion: current,
          targets,
          artifactTargets: artifacts,
          channel: 'next → 精确验证 → latest',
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
                    .filter(
                      (s) =>
                        !done(prior?.steps[s]) &&
                        (!targets ||
                          !['mcp', 'dsh', 'mcpVerify', 'dshVerify'].includes(
                            s,
                          ) ||
                          targets.includes(s.replace('Verify', ''))),
                    ),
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
      !resume && ['prepare', 'all', 'mcp', 'dsh', 'npm'].includes(command),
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
      await preflight(target, false, targets)
      mkdirSync(dir)
    }
    const task =
      state ?? newState(target, current, git('rev-parse', 'HEAD'), goal)
    if (!state) {
      if (!artifacts || artifacts.includes('connector'))
        task.connectorChannel = target
      if (targets) {
        task.command = command
        task.targets = targets
        task.artifactTargets = artifacts
        for (const k of ['mcp', 'dsh'])
          if (!targets.includes(k))
            task.steps[k] = task.steps[k + 'Verify'] = 'skipped'
        task.steps.tag = task.steps.handoff = 'skipped'
      }
      task.steps.check = 'success'
      persist(task)
    }
    environment()
    if (command === 'tag')
      assert(done(task.steps.dshVerify), '必须先完成两个 npm 包验收')
    if (command === 'dsh')
      assert(done(task.steps.mcpVerify), '必须先完成 MCP 验收')
    if (!targets && ['mcp', 'npm', 'dsh'].includes(command))
      assert(done(task.steps.manifest), '发布阶段不得构建，请先恢复准备步骤')
    if (done(task.steps.version)) guard(task)
    if (done(task.steps.manifest)) {
      // 提交已创建但清单写入被中断时，只允许认领同一版本提交。
      if (!done(task.steps.commit) && git('rev-parse', 'HEAD') !== task.base)
        commit(task, dir)
      validate(dir, task)
    }
    for (const key of ['mcp', 'dsh'])
      if ((!targets || targets.includes(key)) && done(task.steps[key]))
        await verifyRemote(key, dir, task)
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
        check: () => preflight(target, false, targets),
        version: () => synchronize(task),
        test: checked(() => run('pnpm', 'verify:source')),
        build: checked(() => {
          if (!targets) return run('pnpm', 'pack:all')
          for (const k of artifacts)
            run(
              'pnpm',
              'pack:' + (k === 'connector' ? 'workbuddy:connector:local' : k),
            )
        }),
        verify: checked(() => {
          if (!targets) return run('pnpm', 'verify:artifacts')
          for (const k of artifacts)
            run(
              'pnpm',
              'verify:' + (k === 'connector' ? 'workbuddy:connector' : k),
            )
          run(
            process.execPath,
            'scripts/release/manifest.mjs',
            '--verified',
            '--targets=' + artifacts.join(','),
          )
        }),
        manifest: checked(() => {
          task.checksum = seal(dir, task)
        }),
        commit: () => {
          validate(dir, task)
          commit(task, dir)
        },
        mcp: () => publish('mcp', dir, task),
        mcpVerify: () => promote('mcp', dir, task),
        dsh: () => publish('dsh', dir, task),
        dshVerify: () => promote('dsh', dir, task),
        tag: () => {
          validate(dir, task)
          tag(task)
        },
        handoff: () => {
          const m = read(join(dir, 'manifest.json'))
          console.log(
            '候选 Connector（仅本地验证，不用于提审）',
            join(dir, m.artifacts.connector.relativePath),
          )
          console.log(
            'MCP 已发布；请指定独立 Connector 版本，执行 pnpm release:connector --version X.Y.Z',
          )
          console.log(
            'Expert 待 Connector 上架后人工上传',
            join(dir, m.artifacts.expert.relativePath),
          )
          console.log(
            '先审核上架 Connector，确认协议与线上 MCP 一致后再提交 Expert。未推送 Git，未提交市场。',
          )
        },
      },
      persist,
    )
    if (existsSync(join(dir, 'manifest.json'))) validate(dir, task)
    if (task.complete && task.targets?.includes('mcp'))
      console.log(
        'MCP 已发布；正式 Connector 单独打包：pnpm release:connector --version X.Y.Z',
      )
    console.log('已完成至', task.goal, dir)
  })
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  await release(process.argv[2], process.argv.slice(3))
