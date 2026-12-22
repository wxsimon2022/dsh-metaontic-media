import assert from 'node:assert/strict'
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { manifest } from './manifest.mjs'
import {
  assertReleaseVersion,
  renderConnectorConfig,
} from './connector-config.mjs'

const root = join(import.meta.dirname, '../..')
const source = join(root, 'apps/workbuddy/connector')

// 本地候选包仍可离线构建，正式重打包显式传入两个独立版本。
export function connectorVersions({ connectorVersion, mcpVersion } = {}) {
  const localMcp = JSON.parse(
    readFileSync(join(root, 'apps/mcp/package.json'), 'utf8'),
  )
  return {
    connectorVersion: assertReleaseVersion(
      connectorVersion ?? manifest('workbuddy').version,
    ),
    mcpVersion: assertReleaseVersion(mcpVersion ?? localMcp.version),
  }
}

export function buildConnector(output, { connectorVersion, mcpVersion }) {
  const meta = JSON.parse(
    readFileSync(join(source, 'connector-meta.json'), 'utf8'),
  )
  const schema = JSON.parse(
    readFileSync(join(source, 'token-schema.json'), 'utf8'),
  )
  const [field] = schema.fields
  assert(
    schema.fields.length === 1 &&
      field.key === 'METAONTIC_API_KEY' &&
      field.type === 'password' &&
      field.required === true &&
      !('defaultValue' in field),
    '发布表单仅允许单个无默认值的密码字段',
  )
  const config = renderConnectorConfig(
    readFileSync(join(source, 'mcp.json'), 'utf8'),
    mcpVersion,
  )
  mkdirSync(output, { recursive: true })
  writeFileSync(
    join(output, 'connector-meta.json'),
    JSON.stringify(
      { ...meta, version: assertReleaseVersion(connectorVersion) },
      null,
      2,
    ) + '\n',
  )
  copyFileSync(
    join(source, 'token-schema.json'),
    join(output, 'token-schema.json'),
  )
  copyFileSync(join(source, 'icon.png'), join(output, 'icon.png'))
  writeFileSync(join(output, 'mcp.json'), config)
}
