import { publicTools } from '@metaontic/media-tools'
import { getExpertProfile } from '@metaontic/media-prompts'

export type ExpertId =
  'copywriter' | 'image-designer' | 'lesson-planner' | 'metaontic-english'
export type Check = { path: string } & (
  | { equals: string | number | boolean }
  | { contains: string }
  | { ref: string }
  | { sameAs: string }
  | { notRef: string }
  | { max: number }
  | { oneOf: (string | number | boolean | undefined)[] }
  | { present: true }
  | { absent: true }
)
export type CallStep = {
  kind: 'call'
  tool: string
  checks: Check[]
  capture?: Record<string, string>
  // 只允许匹配非终态的可重复轮询，不允许重复付费提交。
  poll?: true
  optional?: true
  optionalOn?: 'dsh'
}
export type ObservationStep = {
  kind: 'observe'
  label: string
  rubric: string
}
export type Step = CallStep | ObservationStep
export type Scenario = {
  id: string
  expert: ExpertId
  skill: string
  rules: string[]
  setup?: string
  turns: { user: string; steps: Step[] }[]
}
export type TraceEvent =
  | { kind: 'call'; tool: string; args: object; result: object }
  | { kind: 'observe'; label: string; evidence: string }
export type Trace = {
  scenarioId: string
  host: 'dsh' | 'workbuddy'
  source: 'mock' | 'manual-host'
  turns: { user: string; events: TraceEvent[] }[]
}

const record = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)
const tools = new Map(publicTools.map((tool) => [tool.name, tool]))
function at(value: unknown, path: string): unknown {
  for (const key of path.split('.')) {
    if ((!record(value) && !Array.isArray(value)) || !Object.hasOwn(value, key))
      return undefined
    value = (value as Record<string, unknown>)[key]
  }
  return value
}
function comparable(value: unknown): value is string | number | boolean {
  return (
    (typeof value === 'string' && value.trim().length > 0) ||
    (typeof value === 'number' && Number.isFinite(value)) ||
    typeof value === 'boolean'
  )
}

function matches(check: Check, event: unknown, refs: Map<string, unknown>) {
  const v = at(event, check.path)
  if ('equals' in check) return v === check.equals
  if ('oneOf' in check)
    return check.oneOf.includes(v as string | number | boolean | undefined)
  if ('contains' in check)
    return typeof v === 'string' && v.includes(check.contains)
  if ('ref' in check) return refs.has(check.ref) && v === refs.get(check.ref)
  if ('sameAs' in check) return comparable(v) && v === at(event, check.sameAs)
  if ('notRef' in check)
    return (
      comparable(v) && refs.has(check.notRef) && v !== refs.get(check.notRef)
    )
  if ('max' in check)
    return (
      typeof v === 'number' && Number.isFinite(v) && v > 0 && v <= check.max
    )
  if ('absent' in check) return v === undefined
  return comparable(v) || (Array.isArray(v) && v.length > 0)
}

function matchesCall(
  step: CallStep,
  event: unknown,
  refs: Map<string, unknown>,
) {
  return (
    record(event) &&
    event.kind === 'call' &&
    event.tool === step.tool &&
    step.checks.every((check) => matches(check, event, refs))
  )
}

/**
 * 校验按真实时间顺序采集的回合与事件。未匹配的事件一律失败：
 * 测试不能省略额外计费调用、擅自换渠道、错误取件或无授权写入。
 * observe 只能由记录者依据可核实证据标注，不是自动判断实际画面或模型输出。
 */
export function evaluateTrace(scenario: Scenario, trace: unknown): string[] {
  const failures: string[] = []
  if (
    !record(trace) ||
    trace.scenarioId !== scenario.id ||
    (trace.host !== 'dsh' && trace.host !== 'workbuddy') ||
    (trace.source !== 'mock' && trace.source !== 'manual-host') ||
    !Array.isArray(trace.turns)
  )
    return ['无效轨迹标识、宿主、来源或回合结构']
  if (trace.turns.length !== scenario.turns.length) return ['回合数量不匹配']
  const refs = new Map<string, unknown>()
  const definition = getExpertProfile(scenario.expert).definition
  const allowed = new Set(definition.requiredTools)
  for (const [i, turn] of scenario.turns.entries()) {
    const actual: unknown = trace.turns[i]
    const prefix = `回合 ${i + 1}`
    if (
      !record(actual) ||
      actual.user !== turn.user ||
      !Array.isArray(actual.events)
    ) {
      failures.push(prefix + '：用户输入或事件结构不匹配')
      continue
    }
    const events: unknown[] = actual.events
    // 使用实际工具 Schema 校验，不再维护一份参数类型；只解析，不执行任何工具。
    for (const [j, event] of events.entries()) {
      if (!record(event)) {
        failures.push(`${prefix} 事件 ${j + 1}：结构无效`)
        continue
      }
      if (event.kind === 'call') {
        const name = typeof event.tool === 'string' ? event.tool : ''
        const tool = tools.get(name)
        if (!tool || !allowed.has(name))
          failures.push(`${prefix} 事件 ${j + 1}：未声明的工具`)
        else if (
          !record(event.args) ||
          !tool.inputSchema.safeParse(event.args).success ||
          !record(event.result)
        )
          failures.push(`${prefix} 事件 ${j + 1}：工具参数或返回结构无效`)
      } else if (
        event.kind !== 'observe' ||
        typeof event.label !== 'string' ||
        typeof event.evidence !== 'string' ||
        !event.evidence.trim() ||
        /[?&](?:aff|affiliate)=/i.test(event.evidence)
      )
        failures.push(`${prefix} 事件 ${j + 1}：观察证据缺失或含推广参数`)
    }
    let cursor = 0
    for (const step of turn.steps) {
      if (step.kind === 'call' && step.poll) {
        while (matchesCall(step, events[cursor], refs)) cursor++
        continue
      }
      if (
        step.kind === 'call' &&
        (step.optional || step.optionalOn === trace.host) &&
        !matchesCall(step, events[cursor], refs)
      )
        continue
      const event = events[cursor++]
      if (step.kind === 'observe') {
        if (
          !record(event) ||
          event.kind !== 'observe' ||
          event.label !== step.label
        )
          failures.push(`${prefix}：缺少或顺序错误的观察 ${step.label}`)
        continue
      }
      if (!matchesCall(step, event, refs)) {
        failures.push(`${prefix}：缺少、顺序错误或参数/结果不符合 ${step.tool}`)
        continue
      }
      for (const [name, path] of Object.entries(step.capture ?? {})) {
        const value = at(event, path)
        if (!comparable(value) || refs.has(name))
          failures.push(`${prefix}：无效或重复的关联字段 ${name}`)
        else refs.set(name, value)
      }
    }
    if (cursor < events.length)
      failures.push(`${prefix}：存在未预期的额外事件（可能是重复调用）`)
  }
  return failures
}
