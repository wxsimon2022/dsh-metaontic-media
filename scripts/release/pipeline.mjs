import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import {
  ARTIFACT_TARGETS,
  isFullTargets,
  parseTargets,
  targetType,
  targetId,
} from './targets.mjs'

const pnpm = (...args) => ['pnpm', ...args]
const node = (...args) => [process.execPath, ...args]
const workbuddy = (...args) =>
  pnpm('--filter', '@metaontic/media-workbuddy', 'run', 'build', ...args)

export function runCommand([command, ...args]) {
  const label = [command, ...args].join(' ')
  const started = performance.now()
  console.log('[pipeline] start', label)
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: 'inherit' })
    child.once('error', reject)
    child.once('close', (code, signal) => {
      console.log(
        '[pipeline]',
        label,
        Math.round(performance.now() - started) + 'ms',
      )
      if (code === 0) resolve()
      else reject(Error(label + ' failed: ' + (signal ?? code)))
    })
  })
}

// 所有已开始的子进程退出后才返回失败，避免恢复任务与仍在写文件的子进程并发。
export async function parallel(tasks) {
  const results = await Promise.allSettled(
    tasks.map((task) => Promise.resolve().then(task)),
  )
  const errors = results.filter((result) => result.status === 'rejected')
  if (errors.length)
    throw new AggregateError(
      errors.map((result) => result.reason),
      errors.map((result) => String(result.reason)).join('; '),
    )
}

async function sequence(commands, run) {
  for (const command of commands) await run(command)
}

const sourceTests = ['test', 'test:contracts', 'test:compatibility']

export async function verifySource(run = runCommand) {
  await run(pnpm('version:check'))
  // 静态检查可独立并行；CPU 密集的图片测试单独运行，避免与编译检查争抢资源。
  await parallel([
    () => sequence([pnpm('typecheck'), pnpm('lint')], run),
    () => sequence([pnpm('format:check'), pnpm('check:boundaries')], run),
  ])
  await sequence(
    sourceTests.map((script) => pnpm(script)),
    run,
  )
}

function validatedTargets(targets) {
  return parseTargets(targets.join(','))
}

export async function buildTargets(targets, run = runCommand) {
  targets = validatedTargets(targets)
  // 运行时需要完整公共依赖；独立 Expert 只消耗 prompts，Connector 不依赖公共包。
  if (targets.includes('mcp') || targets.includes('dsh')) {
    await run(pnpm('build:packages'))
  } else {
    await run(pnpm('version:check'))
    if (targets.some((key) => targetType(key) === 'expert'))
      await run(pnpm('--filter', '@metaontic/media-prompts', 'run', 'build'))
  }
  const commands = []
  if (targets.includes('mcp')) commands.push(node('scripts/build/mcp.mjs'))
  if (targets.includes('dsh'))
    commands.push(pnpm('--filter', 'dsh-metaontic-media', 'run', 'build'))
  // 全量保留 WorkBuddy 应用运行时构建；部分发版仅组装目标资源，互不清理。
  if (isFullTargets(targets)) commands.push(workbuddy())
  else {
    for (const key of targets) {
      const type = targetType(key)
      if (type === 'connector')
        commands.push(
          key === 'connector'
            ? workbuddy('connector')
            : node('scripts/build/connector.mjs', '--id=' + targetId(key)),
        )
      if (type === 'expert')
        commands.push(
          node(
            'scripts/build/expert.mjs',
            ...(key === 'expert' ? [] : ['--id=' + targetId(key)]),
          ),
        )
    }
  }
  await parallel(commands.map((command) => () => run(command)))
}

function artifactCommand(key, action) {
  const type = targetType(key)
  const idArg = key.includes(':') ? ['--id=' + targetId(key)] : []
  if (key === 'mcp' || type === 'expert')
    return node('scripts/release/' + type + '.mjs', action, ...idArg)
  return node(
    'scripts/release/artifact.mjs',
    action,
    key === 'dsh' ? 'dsh' : 'workbuddy',
    ...idArg,
  )
}

function manifestCommand(targets, verified = false) {
  return node(
    'scripts/release/manifest.mjs',
    ...(verified ? ['--verified'] : []),
    ...(!isFullTargets(targets) ? ['--targets=' + targets.join(',')] : []),
  )
}

export async function packTargets(targets, run = runCommand) {
  targets = validatedTargets(targets)
  await buildTargets(targets, run)
  // 四个打包脚本使用独立临时目录和不同归档路径，清单在全部完成后串行写入。
  await parallel(targets.map((key) => () => run(artifactCommand(key, 'pack'))))
  if (isFullTargets(targets)) await run(manifestCommand(targets))
}

async function verifyBuiltTargets(targets, run) {
  await parallel(
    targets.map((key) => () => run(artifactCommand(key, 'verify'))),
  )
  if (isFullTargets(targets)) await run(pnpm('test:integration'))
  await run(manifestCommand(targets, true))
}

export async function verifyProduct(targets, run = runCommand) {
  targets = validatedTargets(targets)
  assert.equal(targets.length, 1)
  await run(pnpm('version:check'))
  if (targetType(targets[0]) === 'expert')
    await run(pnpm('--filter', '@metaontic/media-prompts', 'run', 'build'))
  await run(artifactCommand(targets[0], 'verify'))
}

export async function verifyTargets(targets, run = runCommand) {
  targets = validatedTargets(targets)
  await run(pnpm('version:check'))
  // 单独验收或恢复时从源码重建 Expert 的提示词参考，不依赖上一进程的缓存。
  if (targets.some((key) => targetType(key) === 'expert'))
    await run(pnpm('--filter', '@metaontic/media-prompts', 'run', 'build'))
  await verifyBuiltTargets(targets, run)
}

export async function verifyAll(run = runCommand) {
  await verifySource(run)
  await packTargets(ARTIFACT_TARGETS, run)
  // 同一进程刚完成公共构建，直接复用；Expert 校验仍独立重建参考文件并逐字节比较。
  await verifyBuiltTargets(ARTIFACT_TARGETS, run)
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const [action, ...args] = process.argv.slice(2).filter((arg) => arg !== '--')
  if (action === 'source' || action === 'all') {
    assert.equal(args.length, 0, '完整验收不接受目标参数')
    await (action === 'source' ? verifySource() : verifyAll())
  } else {
    assert(['build', 'pack', 'verify'].includes(action), '未知流水线阶段')
    assert(
      args.length === 1 && args[0].startsWith('--targets='),
      '必须显式指定 --targets',
    )
    const targets = parseTargets(args[0].slice('--targets='.length))
    await { build: buildTargets, pack: packTargets, verify: verifyTargets }[
      action
    ](targets)
  }
}
