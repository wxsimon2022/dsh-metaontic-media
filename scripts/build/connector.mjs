import {
  copyFileSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  rmSync,
} from 'node:fs'
import { join } from 'node:path'
import {
  defaultConnectorId,
  connectorSource,
  connectorOutput,
  productId,
} from './products.mjs'
import { pathToFileURL } from 'node:url'
import { manifest } from './manifest.mjs'
import {
  assertReleaseVersion,
  assertTokenPresentation,
  renderConnectorConfig,
} from './connector-config.mjs'

const root = join(import.meta.dirname, '../..')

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

export function buildConnector(
  output,
  { connectorVersion, mcpVersion, id = defaultConnectorId },
) {
  output ??= connectorOutput(id)
  const source = connectorSource(id)
  const meta = JSON.parse(
    readFileSync(join(source, 'connector-meta.json'), 'utf8'),
  )
  const schema = JSON.parse(
    readFileSync(join(source, 'token-schema.json'), 'utf8'),
  )
  assertTokenPresentation(schema)
  const config = renderConnectorConfig(
    readFileSync(join(source, 'mcp.json'), 'utf8'),
    mcpVersion,
    id,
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

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const id = productId(process.argv.slice(2), 'connector')
  rmSync(connectorOutput(id), { recursive: true, force: true })
  buildConnector(undefined, { ...connectorVersions(), id })
}
