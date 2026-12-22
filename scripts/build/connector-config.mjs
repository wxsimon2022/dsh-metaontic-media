import assert from 'node:assert/strict'

export function renderConnectorConfig(template, version) {
  assert.match(version, /^\d+\.\d+\.\d{1,2}$/)
  const rendered = template.replaceAll('{{VERSION}}', version)
  assert(!rendered.includes('{{VERSION}}'), 'Connector 版本占位符未替换')
  const config = JSON.parse(rendered)
  const server = config.mcpServers?.['metaontic-ai']
  assert.deepEqual(Object.keys(config.mcpServers ?? {}), ['metaontic-ai'])
  assert.deepEqual(server, {
    type: 'stdio',
    command: 'npx',
    args: ['-y', `metaontic-media-mcp@${version}`],
    timeout: 60000,
    runtime: { type: 'node', version: '22' },
    env: { METAONTIC_API_KEY: '${METAONTIC_API_KEY}' },
  })
  assert(!/@(?:latest|next|beta)|--prefer-online|[*^~]/.test(rendered))
  return rendered.endsWith('\n') ? rendered : rendered + '\n'
}
