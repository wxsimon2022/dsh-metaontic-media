import { describe, expect, it } from 'vitest'
import { renderConnectorConfig } from '../scripts/build/connector-config.mjs'

const template = `{"mcpServers":{"metaontic-ai":{"type":"stdio","command":"npx","args":["-y","metaontic-media-mcp@{{MCP_VERSION}}"],"timeout":60000,"runtime":{"type":"node","version":"22"},"npmRegistry":"https://registry.npmjs.org/","env":{"METAONTIC_API_KEY":"\u0024{METAONTIC_API_KEY}"}}}}`

describe('Connector MCP 精确版本配置', () => {
  it('渲染精确版本并保留环境变量占位符', () => {
    const value = renderConnectorConfig(template, '1.0.7')
    expect(value).toContain('metaontic-media-mcp@1.0.7')
    expect(value).toContain('${METAONTIC_API_KEY}')
    expect(value).not.toContain('{{MCP_VERSION}}')
  })
  it.each(['latest', 'next', '1.0', '1.*', '^1.0.7', '~1.0.7', '1.0.7-beta'])(
    '拒绝非正式精确版本 %s',
    (version) => {
      expect(() => renderConnectorConfig(template, version)).toThrow()
    },
  )
  it('结构校验不依赖 JSON 字段顺序，并拒绝非预期字段', () => {
    const reordered = JSON.stringify({
      mcpServers: {
        'metaontic-ai': {
          env: { METAONTIC_API_KEY: '${METAONTIC_API_KEY}' },
          runtime: { version: '22', type: 'node' },
          npmRegistry: 'https://registry.npmjs.org/',
          timeout: 60000,
          args: ['-y', 'metaontic-media-mcp@{{MCP_VERSION}}'],
          command: 'npx',
          type: 'stdio',
        },
      },
    })
    expect(() => renderConnectorConfig(reordered, '1.0.7')).not.toThrow()
    expect(() =>
      renderConnectorConfig(
        template.replace('"timeout":60000', '"extra":true,"timeout":60000'),
        '1.0.7',
      ),
    ).toThrow()
  })
  it('仅历史归档允许缺少 registry，新包不依赖默认镜像且拒绝任意 registry', () => {
    const old = template.replace(
      '"npmRegistry":"https://registry.npmjs.org/",',
      '',
    )
    expect(() => renderConnectorConfig(old, '1.0.7')).toThrow()
    expect(() =>
      renderConnectorConfig(old, '1.0.7', 'metaontic-ai', {
        allowLegacyRegistry: true,
      }),
    ).not.toThrow()
    const bad = template.replace(
      'https://registry.npmjs.org/',
      'https://example.invalid/',
    )
    expect(() =>
      renderConnectorConfig(bad, '1.0.7', 'metaontic-ai', {
        allowLegacyRegistry: true,
      }),
    ).toThrow()
  })
})
