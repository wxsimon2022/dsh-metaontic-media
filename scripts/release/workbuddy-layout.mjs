import { join } from 'node:path'
import { assertReleaseVersion } from '../build/connector-config.mjs'
import {
  connectorDefinition,
  educationConnectorId,
  expertDefinition,
} from '../build/products.mjs'

// 产品 ID 决定目录，公开包名决定文件名。教育连接器独立发布，沿用同一目录规则。
function connectorId(id) {
  return id === educationConnectorId ? id : connectorDefinition(id).id
}
export function connectorDirectory(root, version, id) {
  return join(
    root,
    assertReleaseVersion(version),
    'workbuddy',
    'connector',
    connectorId(id),
  )
}
export function connectorFile(id, version, candidate = false) {
  return (
    connectorId(id) +
    '-connector-' +
    assertReleaseVersion(version) +
    (candidate ? '-candidate' : '') +
    '.zip'
  )
}
export function candidatePath(root, version, id) {
  return join(
    root,
    'dist/workbuddy/connector-candidate',
    connectorId(id),
    connectorFile(id, version, true),
  )
}
export function expertRelativePath(id, version, patch = '') {
  const expert = expertDefinition(id)
  return (
    'workbuddy/expert/' +
    expert.id +
    '/' +
    expert.packageId +
    '-' +
    assertReleaseVersion(version) +
    patch +
    '.zip'
  )
}
