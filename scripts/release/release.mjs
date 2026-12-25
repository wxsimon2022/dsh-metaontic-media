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
  educationStages,
  stages,
  read,
} from './journal.mjs'
import { seal, validate } from './archive.mjs'
import { synchronize, guard, commit, tag } from './git.mjs'
import { publish, verifyRemote } from './registry.mjs'
import {
  ARTIFACT_TARGETS,
  PACK_SCRIPTS,
  VERIFY_SCRIPTS,
  commandTargets,
  isFullTargets,
  parseTargets,
  targetType,
} from './targets.mjs'

const goals = {
  prepare: 'manifest',
  build: 'manifest',
  all: 'handoff',
  npm: 'dshVerify',
  education: 'educationVerify',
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
  const preflightOnly = args.includes('--preflight-only')
  assert(
    !preflightOnly || command === 'check',
    '--preflight-only 仅适用于 release:check',
  )
  const resume = command === 'resume' || args.includes('--resume')
  assert(!offline || command === 'check', '离线模式仅适用于 release:check')
  const rest = []
  let requestedTargets
  const raw = args.filter((arg) => arg !== '--')
  for (let index = 0; index < raw.length; index++) {
    const arg = raw[index]
    if (
      ['--dry-run', '--resume', '--offline', '--preflight-only'].includes(arg)
    )
      continue
    if (arg === '--version' || arg === '--targets') {
      const value = raw[++index]
      assert(value && !value.startsWith('--'), arg + ' 缺少参数')
      if (arg === '--version') rest.push(value)
      else {
        assert(!requestedTargets, '--targets 只能指定一次')
        requestedTargets = parseTargets(value)
      }
      continue
    }
    if (arg.startsWith('--version=')) {
      rest.push(arg.slice('--version='.length))
      continue
    }
    if (arg.startsWith('--targets=')) {
      assert(!requestedTargets, '--targets 只能指定一次')
      requestedTargets = parseTargets(arg.slice('--targets='.length))
      continue
    }
    rest.push(arg)
  }
  assert(rest.length <= 1, '只允许一个目标版本')
  const change = rest[0] ?? 'patch'
  if (requestedTargets)
    assert(
      ['prepare', 'build'].includes(command) ||
        (command === 'check' && preflightOnly),
      command === 'resume'
        ? '恢复任务沿用原目标，不接受 --targets'
        : '当前命令不接受 --targets',
    )
  const current = readProject().pkg.version
  const prior = pending()
  if (
    !prior &&
    !(command === 'prepare' && resume) &&
    ['prepare', 'build'].includes(command) &&
    !requestedTargets
  )
    throw Error(
      '请使用 --targets 指定本次发版模块（如 --targets=expert；全量发版使用 --targets=all）',
    )
  if (prior && requestedTargets)
    assert.equal(
      requestedTargets.join(','),
      (prior.targets ?? ARTIFACT_TARGETS).join(','),
      '恢复任务不能更换发版模块',
    )
  const impliedTargets = commandTargets(command)
  const targets = prior ? prior.targets : (impliedTargets ?? requestedTargets)
  if (prior?.targets && !['resume', 'check', 'build'].includes(command)) {
    assert(!['all', 'tag'].includes(command), '部分发版任务不支持 ' + command)
    if (
      prior.command &&
      prior.command !== 'prepare' &&
      prior.command !== command
    )
      throw Error('独立任务只能恢复原目标')
    const required = commandTargets(command)
    if (required)
      for (const key of required)
        assert(prior.targets.includes(key), '本次发布任务不包含 ' + key)
  }
  const education = targets?.includes('education')
  if (command === 'education') assert(education, '请先准备教育 MCP')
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
  const full = !targets || isFullTargets(targets)
  const selectedTargets = full ? undefined : targets
  // 续发沿用历史任务原始产物集合，避免改变已封存归档。
  const artifacts = prior
    ? (prior.artifactTargets ?? prior.targets ?? [...ARTIFACT_TARGETS])
    : (deliveryTargets(targets) ?? [...ARTIFACT_TARGETS])
  const selectedArtifacts = full ? undefined : artifacts
  const grouped = Boolean(
    selectedTargets && (artifacts.length > 1 || artifacts[0].includes(':')),
  )
  const targetArg = '--targets=' + artifacts.join(',')
  // 多目标通过同一流水线构建公共包一次；单目标保留现有独立命令。
  const packInvocation = grouped
    ? ['pack:targets', targetArg]
    : selectedTargets
      ? [PACK_SCRIPTS[artifacts[0]]]
      : ['pack:all']
  const verifyInvocation = grouped
    ? ['verify:targets', targetArg]
    : selectedTargets
      ? [VERIFY_SCRIPTS[artifacts[0]]]
      : ['verify:artifacts']
  const packCommands = [packInvocation.join(' ')]
  const verifyCommands = [verifyInvocation.join(' ')]
  if (dry) {
    console.log(
      JSON.stringify(
        {
          action: command === 'prepare' ? 'prepare-only' : command,
          currentVersion: current,
          targets,
          artifactTargets: artifacts,
          channel:
            selectedTargets &&
            !selectedTargets.some(
              (key) => key === 'education' || key === 'mcp' || key === 'dsh',
            )
              ? 'local'
              : 'next → 精确验证 → latest',
          targetVersion: target,
          resumeAvailable: !!prior,
          packCommands,
          verifyCommands,
          artifacts:
            prior && done(prior.steps.manifest)
              ? read(join('releases', target, 'manifest.json')).artifacts
              : undefined,
          wouldRun:
            command === 'build' && !prior
              ? packCommands
              : command === 'check'
                ? preflightOnly
                  ? ['preflight']
                  : ['preflight', 'verify:source', 'build']
                : (education ? educationStages : stages)
                    .slice(
                      0,
                      (education ? educationStages : stages).indexOf(goal) + 1,
                    )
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
    return locked(false, () => {
      run('pnpm', ...packInvocation)
    })
  }
  if (command === 'check') {
    assert(!prior, '存在未完成任务，请使用 release:resume')
    await preflight(target, offline, selectedTargets)
    if (!preflightOnly) {
      run('pnpm', 'verify:source')
      run('pnpm', 'build')
    }
    console.log(
      preflightOnly
        ? '仅预检通过，尚未完成源码测试和构建'
        : offline
          ? '离线检查通过，未连接 npm'
          : '发布前检查通过',
    )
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
      if (education)
        task.steps = Object.fromEntries(
          educationStages.map((k) => [k, 'pending']),
        )
      task.artifactTargets = artifacts
      if (
        !selectedTargets ||
        selectedTargets.some((key) => targetType(key) === 'connector')
      )
        task.connectorChannel = target
      if (selectedTargets) {
        task.command = command
        task.targets = selectedTargets
        task.artifactTargets = selectedArtifacts
        if (
          !selectedTargets.some(
            (key) => key === 'education' || key === 'mcp' || key === 'dsh',
          )
        )
          task.steps.commit = 'skipped'
        if (!education)
          for (const k of ['mcp', 'dsh'])
            if (!selectedTargets.includes(k))
              task.steps[k] = task.steps[k + 'Verify'] = 'skipped'
        if (!education) task.steps.tag = task.steps.handoff = 'skipped'
      }
      task.steps.check = 'success'
      persist(task)
    }
    environment()
    if (command === 'tag')
      assert(done(task.steps.dshVerify), '必须先完成两个 npm 包验收')
    if (command === 'dsh')
      assert(done(task.steps.mcpVerify), '必须先完成 MCP 验收')
    if (!selectedTargets && ['mcp', 'npm', 'dsh'].includes(command))
      assert(done(task.steps.manifest), '发布阶段不得构建，请先恢复准备步骤')
    if (done(task.steps.version)) guard(task)
    if (done(task.steps.manifest)) {
      // 提交已创建但清单写入被中断时，只允许认领同一版本提交。
      if (!done(task.steps.commit) && git('rev-parse', 'HEAD') !== task.base)
        commit(task, dir)
      validate(dir, task)
    }
    for (const key of education ? ['education'] : ['mcp', 'dsh'])
      if (
        (!selectedTargets || selectedTargets.includes(key)) &&
        done(task.steps[key])
      )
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
          run('pnpm', ...packInvocation)
        }),
        verify: checked(() => {
          run('pnpm', ...verifyInvocation)
          if (!selectedTargets || grouped) return
          run(
            process.execPath,
            'scripts/release/manifest.mjs',
            '--verified',
            '--targets=' + selectedArtifacts.join(','),
          )
        }),
        manifest: checked(() => {
          task.checksum = seal(dir, task)
        }),
        commit: () => {
          validate(dir, task)
          commit(task, dir)
        },
        education: () => publish('education', dir, task),
        educationVerify: () => promote('education', dir, task),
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
            Object.entries(m.artifacts)
              .filter(([key]) => targetType(key) === 'connector')
              .map(([, artifact]) => join(dir, artifact.relativePath)),
          )
          console.log(
            'MCP 已发布；请指定独立 Connector 版本，执行 pnpm release:connector --version X.Y.Z',
          )
          console.log(
            'Expert 待 Connector 上架后人工上传',
            Object.entries(m.artifacts)
              .filter(([key]) => targetType(key) === 'expert')
              .map(([, artifact]) => join(dir, artifact.relativePath)),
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
