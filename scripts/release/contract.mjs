import { isDeepStrictEqual } from 'node:util'
import { readFileSync } from 'node:fs'
export const published = JSON.parse(
  readFileSync(
    new URL('../../docs/mcp/published-1.0.6.json', import.meta.url),
    'utf8',
  ),
)

export function compareContracts(previous, tools, results) {
  const failures = []
  function check(old, next, path) {
    if (!next) {
      failures.push(path + ' 已删除，请保留旧入口或字段')
      return
    }
    // 1.0.6 未在 Schema 标注这三个已有默认值。
    const legacyDefaults = {
      'image_generate.aspectRatio': 'auto',
      'image_generate.count': 1,
      'image_generate.purpose': 'general',
    }
    const annotated =
      previous === published &&
      old.default === undefined &&
      Object.hasOwn(legacyDefaults, path) &&
      next.default === legacyDefaults[path]
    if (!annotated && !isDeepStrictEqual(old.default, next.default))
      failures.push(path + ' 默认值变化')
    // 旧 count 是 number 且常量 1，有效值集合并未缩小。
    const integerConstant =
      old.type === 'number' &&
      next.type === 'integer' &&
      Number.isInteger(old.const) &&
      old.const === next.const
    if (old.type !== next.type && !integerConstant)
      failures.push(path + ' 类型变化 ' + old.type + ' → ' + next.type)
    for (const key of next.required ?? [])
      if (!old.required?.includes(key))
        failures.push(path + '.' + key + ' 新增必填，请改为可选')
    for (const [key, val] of Object.entries(old.properties ?? {}))
      check(val, next.properties?.[key], path + '.' + key)
    if (old.items) check(old.items, next.items, path + '[]')
    if (
      next.enum &&
      (!old.enum || old.enum.some((v) => !next.enum.includes(v)))
    )
      failures.push(path + ' 枚举收窄')
    if (
      old.additionalProperties !== false &&
      next.additionalProperties === false
    )
      failures.push(path + ' 禁止了额外字段')
    for (const k of [
      'minimum',
      'minLength',
      'minItems',
      'maximum',
      'maxLength',
      'maxItems',
    ]) {
      if (next[k] === undefined) continue
      const bound =
        old[k] ?? (typeof old.const === 'number' ? old.const : undefined)
      if (
        bound === undefined ||
        (k.startsWith('min') ? next[k] > bound : next[k] < bound)
      )
        failures.push(path + ' 限制收紧 ' + k)
    }
    for (const k of [
      'pattern',
      'format',
      'const',
      'oneOf',
      'anyOf',
      'allOf',
      'not',
      'exclusiveMinimum',
      'exclusiveMaximum',
      'multipleOf',
    ]) {
      if (next[k] !== undefined && !isDeepStrictEqual(old[k], next[k]))
        failures.push(path + ' 约束变化 ' + k)
    }
    for (const k of Object.keys(old.properties ?? {})) {
      if (!isDeepStrictEqual(old.dependencies?.[k], next.dependencies?.[k]))
        failures.push(path + '.' + k + ' 关联字段变化')
    }
  }
  for (const t of previous.tools) {
    check(
      t.inputSchema,
      tools.find((x) => x.name === t.name)?.inputSchema,
      t.name,
    )
    if (results)
      for (const [field, type] of Object.entries(previous.results[t.name])) {
        if (results[t.name]?.[field] !== type)
          failures.push(
            t.name + '.' + field + ' 旧返回字段缺失或类型改变，应为 ' + type,
          )
      }
  }
  if (failures.length)
    throw Error(
      '发布被阻止，请恢复兼容或提供迁移入口：\n' + failures.join('\n'),
    )
}
