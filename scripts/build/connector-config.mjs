import assert from 'node:assert/strict'

export const officialNpmRegistry = 'https://registry.npmjs.org/'

export function assertReleaseVersion(version) {
  assert.match(version, /^(0|[1-9]\d*)\.\d\.(0|[1-9]\d?)$/)
  return version
}

export function renderConnectorConfig(
  template,
  mcpVersion,
  id = 'metaontic-ai',
  { allowLegacyRegistry = false } = {},
) {
  assertReleaseVersion(mcpVersion)
  const rendered = template.replaceAll('{{MCP_VERSION}}', mcpVersion)
  assert(!rendered.includes('{{'), 'Connector MCP 版本占位符未替换')
  const config = JSON.parse(rendered)
  const server = config.mcpServers?.[id]
  assert.deepEqual(Object.keys(config.mcpServers ?? {}), [id])
  assert.deepEqual(server, {
    type: 'stdio',
    command: 'npx',
    args: ['-y', `metaontic-media-mcp@${mcpVersion}`],
    timeout: 60000,
    runtime: { type: 'node', version: '22' },
    // 仅历史归档可缺此字段。新包固定官方 registry，避免宿主默认镜像滞后。
    ...(allowLegacyRegistry && !Object.hasOwn(server, 'npmRegistry')
      ? {}
      : { npmRegistry: officialNpmRegistry }),
    env: { METAONTIC_API_KEY: '${METAONTIC_API_KEY}' },
  })
  assert(!/@(?:latest|next|beta)|--prefer-online|[*^~]/.test(rendered))
  return rendered.endsWith('\n') ? rendered : rendered + '\n'
}
