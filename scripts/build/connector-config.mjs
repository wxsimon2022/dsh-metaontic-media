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

// 安全字段约束不依赖产品展示文案；所有 Connector 和内置 MCP 共用。
export function assertTokenSchema(schema) {
  const fields = schema?.fields
  assert(Array.isArray(fields) && fields.length === 1)
  const [field] = fields
  assert.equal(field.key, 'METAONTIC_API_KEY')
  assert.equal(field.type, 'password')
  assert.equal(field.required, true)
  for (const name of ['default', 'defaultValue', 'value'])
    assert(!Object.hasOwn(field, name))
}

// 构建源码需要完整可展示的表单，历史包的协议预检只检查安全字段。
export function assertTokenPresentation(schema) {
  assertTokenSchema(schema)
  for (const name of ['title', 'description', 'docLabel'])
    assert(typeof schema[name] === 'string' && schema[name].trim())
  assert.equal(new URL(schema.docUrl).protocol, 'https:')
}
