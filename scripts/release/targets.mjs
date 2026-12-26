import assert from 'node:assert/strict'

import {
  products,
  defaultExpertId,
  defaultConnectorId,
} from '../build/products.mjs'
export function targetKey(type, id) {
  return id === (type === 'expert' ? defaultExpertId : defaultConnectorId)
    ? type
    : type + ':' + id
}
export function targetType(key) {
  return key.split(':')[0]
}
export function targetId(key) {
  return (
    key.split(':')[1] ??
    (key === 'expert' ? defaultExpertId : defaultConnectorId)
  )
}
export const ARTIFACT_TARGETS = [
  'mcp',
  'dsh',
  ...[...products.mediaConnectors.keys()].map((id) =>
    targetKey('connector', id),
  ),
  ...[...products.experts.keys()].map((id) => targetKey('expert', id)),
]

export const PACK_SCRIPTS = {
  education: 'pack:education',
  mcp: 'pack:mcp',
  dsh: 'pack:dsh',
  connector: 'pack:workbuddy:connector:local',
  expert: 'pack:workbuddy:expert',
}

export const VERIFY_SCRIPTS = {
  education: 'verify:education',
  mcp: 'verify:mcp',
  dsh: 'verify:dsh',
  connector: 'verify:workbuddy:connector',
  expert: 'verify:workbuddy:expert',
}

export function parseTargets(value) {
  assert.equal(typeof value, 'string', '--targets 必须是逗号分隔的模块列表')
  const raw = value.trim()
  assert(raw, '--targets 不能为空')
  // 教育包独立发版，不改变已有 all 任务的产物和发布顺序。
  if (raw === 'education') return ['education']
  if (raw === 'all') return [...ARTIFACT_TARGETS]
  const requested = raw.split(',').map((item) => {
    const key = item.trim()
    if (key === 'expert:' + defaultExpertId) return 'expert'
    if (key === 'connector:' + defaultConnectorId) return 'connector'
    return key
  })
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
  if (command === 'education') return [command]
  if (command === 'mcp' || command === 'dsh') return [command]
  if (command === 'npm') return ['mcp', 'dsh']
  return undefined
}
