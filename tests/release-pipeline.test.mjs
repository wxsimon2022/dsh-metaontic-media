import { expect, test } from 'vitest'
import { readFileSync } from 'node:fs'
import { load } from 'js-yaml'
import {
  buildTargets,
  packTargets,
  parallel,
  verifyAll,
  verifyProduct,
  verifySource,
  verifyTargets,
} from '../scripts/release/pipeline.mjs'

const describeCommand = ([command, ...args]) =>
  [command === process.execPath ? 'node' : command, ...args].join(' ')

function recorder(fail) {
  const calls = []
  return {
    calls,
    run: async (command) => {
      const label = describeCommand(command)
      calls.push(label)
      if (label === fail) throw Error('mock failure: ' + label)
    },
  }
}

test('完整验收只构建公共包一次，保留所有原有源码、产物和集成检查', async () => {
  const { calls, run } = recorder()
  await verifyAll(run)
  for (const script of [
    'typecheck',
    'lint',
    'format:check',
    'check:boundaries',
    'test',
    'test:contracts',
    'test:compatibility',
    'test:integration',
    'build:packages',
  ]) {
    expect(calls.filter((line) => line === 'pnpm ' + script)).toHaveLength(1)
  }
  for (const script of [
    'scripts/release/mcp.mjs',
    'scripts/release/artifact.mjs',
    'scripts/release/expert.mjs',
  ]) {
    for (const phase of ['pack', 'verify'])
      expect(
        calls.some((line) => line.startsWith('node ' + script + ' ' + phase)),
      ).toBe(true)
  }
  expect(
    calls.filter((line) =>
      line.includes('scripts/release/artifact.mjs verify'),
    ),
  ).toEqual([
    'node scripts/release/artifact.mjs verify dsh',
    'node scripts/release/artifact.mjs verify workbuddy',
  ])
  expect(
    calls.filter((line) =>
      line.includes('@metaontic/media-workbuddy run build'),
    ),
  ).toEqual(['pnpm --filter @metaontic/media-workbuddy run build'])
  expect(calls.at(-1)).toBe('node scripts/release/manifest.mjs --verified')
  expect(
    calls.some((line) => line.includes('@metaontic/media-prompts run build')),
  ).toBe(false)
})

test('MCP 与 Expert 组合打包一次共享构建，不触碰 DSH 或 Connector', async () => {
  const { calls, run } = recorder()
  await packTargets(['expert', 'mcp'], run)
  expect(calls).toEqual([
    'pnpm build:packages',
    'node scripts/build/mcp.mjs',
    'node scripts/build/expert.mjs',
    'node scripts/release/mcp.mjs pack',
    'node scripts/release/expert.mjs pack',
  ])
})

test('Connector 候选独立构建不需要公共包或 npm 构建', async () => {
  const { calls, run } = recorder()
  await packTargets(['connector'], run)
  expect(calls).toEqual([
    'pnpm version:check',
    'pnpm --filter @metaontic/media-workbuddy run build connector',
    'node scripts/release/artifact.mjs pack workbuddy',
  ])
})

test('多目标恢复验收由专家命令直接读取源码，目标清单在全部通过后写入', async () => {
  const { calls, run } = recorder()
  await verifyTargets(['dsh', 'expert'], run)
  expect(calls).toEqual([
    'pnpm version:check',
    'node scripts/release/artifact.mjs verify dsh',
    'node scripts/release/expert.mjs verify',
    'node scripts/release/manifest.mjs --verified --targets=dsh,expert',
  ])
})

test('构建和验收失败不能进入后续阶段或标记 VERIFIED', async () => {
  const build = recorder('pnpm build:packages')
  await expect(buildTargets(['mcp', 'dsh'], build.run)).rejects.toThrow(
    'mock failure',
  )
  expect(build.calls).toEqual(['pnpm build:packages'])
  const pack = recorder('node scripts/release/expert.mjs pack')
  await expect(packTargets(['mcp', 'expert'], pack.run)).rejects.toThrow(
    'mock failure',
  )
  expect(pack.calls.some((line) => line.includes('manifest.mjs'))).toBe(false)
  const verify = recorder('node scripts/release/artifact.mjs verify dsh')
  await expect(verifyTargets(['mcp', 'dsh'], verify.run)).rejects.toThrow(
    'mock failure',
  )
  expect(verify.calls.some((line) => line.includes('manifest.mjs'))).toBe(false)
  const source = recorder('pnpm typecheck')
  await expect(verifySource(source.run)).rejects.toThrow('mock failure')
  expect(source.calls).toContain('pnpm check:boundaries')
  expect(source.calls).not.toContain('pnpm test')
})

test('并行任务必须等待仍在运行的兄弟任务退出后才能报告失败', async () => {
  let release
  const barrier = new Promise((resolve) => {
    release = resolve
  })
  let settled = false
  const result = parallel([
    () => {
      throw Error('first failed')
    },
    () => barrier,
  ]).catch((error) => {
    settled = true
    return error
  })
  await new Promise(setImmediate)
  expect(settled).toBe(false)
  release()
  expect(await result).toMatchObject({ message: 'Error: first failed' })
  expect(settled).toBe(true)
})

test('双端 CI 在 PR、主分支和人工触发完整执行，不重复跑普通分支 push', () => {
  const workflow = load(
    readFileSync('.github/workflows/compatibility.yml', 'utf8'),
  )
  expect(workflow.on.push.branches).toEqual(['main', 'master'])
  expect(workflow.on).toHaveProperty('pull_request')
  expect(workflow.on).toHaveProperty('workflow_dispatch')
  expect(workflow.concurrency['cancel-in-progress']).toBe(true)
  expect(
    workflow.jobs.verify.steps.some((step) => step.run === 'pnpm verify'),
  ).toBe(true)
})

test('Expert 单独构建仅编译提示词，不触碰 WorkBuddy 运行时、MCP 或 DSH', async () => {
  const { calls, run } = recorder()
  await packTargets(['expert'], run)
  expect(calls).toEqual([
    'pnpm version:check',
    'node scripts/build/expert.mjs',
    'node scripts/release/expert.mjs pack',
  ])
})

test('备课助手单独验收不写共享 dist，全量独立验收仍准备集成依赖', async () => {
  const single = recorder()
  await verifyProduct(['expert:lesson-planner'], single.run)
  expect(single.calls).toEqual([
    'pnpm version:check',
    'node scripts/release/expert.mjs verify --id=lesson-planner',
  ])
  const full = recorder()
  await verifyTargets(['all'], full.run)
  expect(full.calls[1]).toBe('pnpm --filter @metaontic/media-prompts run build')
  expect(full.calls).toContain('pnpm test:integration')
})
