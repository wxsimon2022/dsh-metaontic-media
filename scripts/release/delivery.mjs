import assert from 'node:assert/strict'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { validate } from './archive.mjs'
import { read } from './journal.mjs'
import { readProject } from '../version/version-utils.mjs'

// npm 发布目标保持独立，配套 ZIP 只参与构建、验收与封存。
export function deliveryTargets(targets) {
  return targets?.includes('mcp') ? [...targets, 'connector'] : targets
}

export function showDelivery(dir, state) {
  const { artifacts } = validate(dir, state)
  const { mcp, connector } = artifacts
  assert(connector, '该归档没有 Connector，请核对版本或独立重打包')
  assert(
    state.steps.mcpVerify === 'success' &&
      mcp?.stableVersion === state.targetVersion,
    'MCP 尚未完成远程验证和正式发布',
  )
  console.log(
    '原始封存 Connector（不含后续修订，市场状态需另行确认）',
    resolve(dir, connector.relativePath),
  )
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const dir = join('releases', readProject().pkg.version)
  showDelivery(dir, read(join(dir, 'release-status.json')))
}
