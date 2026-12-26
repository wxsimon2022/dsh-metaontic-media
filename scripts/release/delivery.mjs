import {
  mediaConnectorDefinition,
  defaultConnectorId,
} from '../build/products.mjs'
import { locked } from './journal.mjs'
import { existsSync, readFileSync } from 'node:fs'
import {
  connectorDeliveryPath,
  syncConnectorDelivery,
  connectorRevisionsDir,
  readConnectorDelivery,
  revisionReport,
} from './revisions.mjs'
import assert from 'node:assert/strict'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { readProject } from '../version/version-utils.mjs'

// npm 独立任务仅归档实际发布目标；候选 ZIP 不属于 npm 发布任务。
export function deliveryTargets(targets) {
  return targets
}

const args = process.argv.slice(2).filter((a) => a !== '--')
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const idIndex = args.indexOf('--id')
  if (idIndex >= 0)
    assert(
      args[idIndex + 1] && !args[idIndex + 1].startsWith('--'),
      '--id 缺少值',
    )
  const id =
    idIndex < 0
      ? defaultConnectorId
      : mediaConnectorDefinition(args[idIndex + 1]).id
  if (idIndex >= 0) args.splice(idIndex, 2)
  const sync = args.at(-1) === '--sync'
  if (sync) args.pop()
  assert(
    !args.length || (args.length === 2 && args[0] === '--version'),
    '用法 release:delivery --version x.y.z [--sync]',
  )
  const version = args[1] ?? readProject().pkg.version
  if (sync)
    await locked(false, async () =>
      syncConnectorDelivery(version, 'releases', id),
    )
  const currentDelivery = readConnectorDelivery(version, 'releases', id)
  const revisions = [
    ...(currentDelivery ? [currentDelivery] : []),
    ...(id === defaultConnectorId
      ? revisionReport(connectorRevisionsDir(version), version)
      : []),
    ...(id === defaultConnectorId
      ? revisionReport(
          join('releases', version, 'workbuddy', 'revisions'),
          version,
        )
      : []),
  ]
  if (revisions.length) console.table(revisions)
  const recommended = revisions.find((row) => row.verified)
  assert(
    recommended,
    '尚未完成正式 Connector 验收，请运行 pnpm release:connector --version ' +
      version,
  )
  const output = connectorDeliveryPath(version, 'releases', id)
  const matches =
    existsSync(output) &&
    readFileSync(output).equals(readFileSync(recommended.file))
  console.log(
    '推荐提交已锁定 npm 版本的修订包（市场状态需另行确认）',
    resolve(matches ? output : recommended.file),
  )
}
