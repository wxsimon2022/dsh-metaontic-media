import assert from 'node:assert/strict'

export const ARTIFACT_TARGETS = ['mcp', 'dsh', 'connector', 'expert']

export const PACK_SCRIPTS = {
  mcp: 'pack:mcp',
  dsh: 'pack:dsh',
  connector: 'pack:workbuddy:connector:local',
  expert: 'pack:workbuddy:expert',
}

export const VERIFY_SCRIPTS = {
  mcp: 'verify:mcp',
  dsh: 'verify:dsh',
  connector: 'verify:workbuddy:connector',
  expert: 'verify:workbuddy:expert',
}

export function parseTargets(value) {
  assert.equal(typeof value, 'string', '--targets 必须是逗号分隔的模块列表')
  const raw = value.trim()
  assert(raw, '--targets 不能为空')
  if (raw === 'all') return [...ARTIFACT_TARGETS]
  const requested = raw.split(',').map((item) => item.trim())
  assert(
    requested.every(Boolean),
    '--targets 不能包含空模块，例如 --targets=expert,mcp',
  )
  assert.equal(new Set(requested).size, requested.length, '--targets 不能重复')
  for (const key of requested)
    assert(
      ARTIFACT_TARGETS.includes(key),
      `未知发版模块 ${key}，可选：${ARTIFACT_TARGETS.join(',')} 或 all`,
    )
  return ARTIFACT_TARGETS.filter((key) => requested.includes(key))
}

export function isFullTargets(targets) {
  return Boolean(
    targets &&
      targets.length === ARTIFACT_TARGETS.length &&
      ARTIFACT_TARGETS.every((key) => targets.includes(key)),
  )
}

export function commandTargets(command) {
  if (command === 'mcp' || command === 'dsh') return [command]
  if (command === 'npm') return ['mcp', 'dsh']
  return undefined
}
