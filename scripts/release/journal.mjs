import { targetType } from './targets.mjs'
import assert from 'node:assert/strict'
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { randomUUID } from 'node:crypto'
import { hostname } from 'node:os'
import { join } from 'node:path'

export function atomic(file, text) {
  const tmp = file + '.' + randomUUID() + '.tmp'
  writeFileSync(tmp, text, { flag: 'wx', mode: 0o600, flush: true })
  renameSync(tmp, file)
}
export const read = (file) => JSON.parse(readFileSync(file, 'utf8'))
export const save = (file, value) =>
  atomic(file, JSON.stringify(value, null, 2) + '\n')
export function history() {
  if (!existsSync('releases')) return []
  return readdirSync('releases')
    .filter((v) => /^\d+\.\d\.\d{1,2}$/.test(v))
    .map((version) => {
      const dir = join('releases', version)
      const file = join(dir, 'release-status.json')
      const state = existsSync(file) ? read(file) : null
      if (state) assert.equal(state.targetVersion, version)
      return { version, dir, state }
    })
}
export function pending() {
  assert(
    !existsSync('releases/.release-in-progress.json'),
    '检测到旧版待恢复任务，请先核实旧状态，禁止重新递增',
  )
  const items = history().filter((row) => row.state && !row.state.complete)
  assert(items.length < 2, '多个未完成任务，请核对归档')
  return items[0]?.state
}
export async function locked(resume, fn) {
  mkdirSync('releases', { recursive: true })
  const lock = 'releases/.publish-lock'
  const token = randomUUID()
  const tmp = lock + '.' + token
  mkdirSync(tmp)
  const owner = { pid: process.pid, host: hostname(), token }
  save(join(tmp, 'owner.json'), owner)
  try {
    if (existsSync(lock)) {
      const prior = read(join(lock, 'owner.json'))
      assert(
        resume && prior.host === owner.host,
        '存在发布锁，请检查后使用 release:resume',
      )
      assert(
        Number.isSafeInteger(prior.pid) &&
          prior.pid > 0 &&
          /^[0-9a-f-]{36}$/.test(prior.token),
        '非法锁信息',
      )
      try {
        process.kill(prior.pid, 0)
        throw Error('已有发布进程运行中')
      } catch (e) {
        if (e.code !== 'ESRCH') throw e
      }
      // 同一旧锁只能被认领一次。保留旧目录，避免两个恢复进程互相移走新锁。
      renameSync(lock, lock + '.stale-' + prior.token)
    }
    renameSync(tmp, lock)
    try {
      return await fn()
    } finally {
      if (read(join(lock, 'owner.json')).token === token) renameSync(lock, tmp)
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
}
export const stages = [
  'check',
  'version',
  'test',
  'build',
  'verify',
  'manifest',
  'commit',
  'mcp',
  'mcpVerify',
  'dsh',
  'dshVerify',
  'tag',
  'handoff',
]
export function newState(targetVersion, fromVersion, base, goal) {
  return {
    targetVersion,
    fromVersion,
    base,
    goal,
    startedAt: new Date().toISOString(),
    steps: Object.fromEntries(stages.map((k) => [k, 'pending'])),
  }
}
export const educationStages = [
  ...stages.slice(0, stages.indexOf('mcp')),
  'education',
  'educationVerify',
]
export async function executeSteps(state, handlers, persist) {
  const order = state.targets?.includes('education') ? educationStages : stages
  assert(order.includes(state.goal))
  for (const step of order) {
    if (!['success', 'skipped'].includes(state.steps[step])) {
      state.steps[step] = 'running'
      persist(state)
      try {
        const result = await handlers[step]()
        state.steps[step] = result === 'skipped' ? 'skipped' : 'success'
      } catch (error) {
        state.steps[step] = 'failed'
        persist(state)
        throw error
      }
      persist(state)
    }
    if (step === state.goal) break
  }
  const nonNpmPrepare =
    state.goal === 'manifest' &&
    state.targets?.every((key) =>
      ['connector', 'expert'].includes(targetType(key)),
    )
  if (
    state.goal === 'handoff' ||
    (state.targets && state.goal.endsWith('Verify')) ||
    nonNpmPrepare
  ) {
    state.complete = true
    persist(state)
  }
}
