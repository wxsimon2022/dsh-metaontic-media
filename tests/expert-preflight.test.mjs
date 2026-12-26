import { test, expect } from 'vitest'
import { assertTokenPresentation } from '../scripts/build/connector-config.mjs'
import { expertDefinition } from '../scripts/build/products.mjs'
import { mcpProbeEnvironment } from '../scripts/release/mcp-env.mjs'
import {
  expertDependencyKind,
  parsePreflightArgs,
  readPinnedVersion,
  assertTokenSchema,
  assertHealth,
  assertMissingKey,
  assertToolContract,
} from '../scripts/release/expert-preflight.mjs'
import {
  resolvePublishedMcp,
  downloadPublishedMcp,
} from '../scripts/release/connector-registry.mjs'

test('教育专家正式模式使用市场依赖，离线模式拒绝混入正式归档', () => {
  for (const local of [true, false]) {
    const args = ['--id=lesson-planner', ...(local ? ['--local'] : [])]
    expect(parsePreflightArgs(args)).toEqual({
      id: 'lesson-planner',
      local,
      connectorZip: undefined,
    })
    const withZip = () =>
      parsePreflightArgs([...args, '--connector-zip=other.zip'])
    if (local) expect(withZip).toThrow()
    else expect(withZip().connectorZip).toMatch(/other.zip$/)
  }
  for (const id of ['lesson-planner', 'metaontic-english'])
    expect(expertDependencyKind(expertDefinition(id))).toBe('market')
  expect(
    readPinnedVersion(
      { args: ['-y', 'metaontic-education-mcp@1.0.20'] },
      'metaontic-education-mcp',
    ),
  ).toBe('1.0.20')
  expect(() =>
    readPinnedVersion(
      { args: ['-y', 'metaontic-media-mcp@1.0.20'] },
      'metaontic-education-mcp',
    ),
  ).toThrow()
  expect(expertDependencyKind(expertDefinition('copywriter'))).toBe('market')
  expect(expertDependencyKind(expertDefinition('image-designer'))).toBe(
    'market',
  )
})

test('默认正式模式，媒体专家均接受正式连接器 ZIP，离线模式禁止混入正式 ZIP', () => {
  expect(parsePreflightArgs(['--id=copywriter'])).toMatchObject({
    id: 'copywriter',
    local: false,
  })
  expect(parsePreflightArgs(['--id=image-designer', '--local'])).toMatchObject({
    id: 'image-designer',
    local: true,
  })
  expect(
    parsePreflightArgs(['--id=copywriter', '--connector-zip=official.zip'])
      .connectorZip,
  ).toMatch(/official\.zip$/)
  expect(
    parsePreflightArgs(['--id=image-designer', '--connector-zip=official.zip'])
      .connectorZip,
  ).toMatch(/official\.zip$/)
  for (const flags of [
    ['--local', '--connector-zip=official.zip'],
    ['--connector-zip=a', '--connector-zip=b'],
    ['--id=unknown'],
    ['--connector-zip='],
    ['--latest'],
  ])
    expect(() => parsePreflightArgs(flags)).toThrow()
})

test.each(['latest', 'next', '^1.0.13', '~1.0.13', '1.0.x', '1.0.13 --other'])(
  '拒绝浮动或非法版本 %s',
  (pin) => {
    expect(() =>
      readPinnedVersion({ args: ['-y', 'metaontic-media-mcp@' + pin] }),
    ).toThrow('MCP_PIN_INVALID')
  },
)
test('独立连接器可锁定与当前项目不同的精确 MCP 版本', () => {
  expect(readPinnedVersion({ args: ['-y', 'metaontic-media-mcp@1.2.3'] })).toBe(
    '1.2.3',
  )
})
test('安全 Token 只允许必填且无预置密钥的密码字段', () => {
  const field = { key: 'METAONTIC_API_KEY', type: 'password', required: true }
  expect(() => assertTokenSchema({ fields: [field] })).not.toThrow()
  for (const extra of [
    { default: '' },
    { defaultValue: 'secret' },
    { value: 'secret' },
    { type: 'text' },
    { required: false },
  ]) {
    expect(() =>
      assertTokenSchema({ fields: [{ ...field, ...extra }] }),
    ).toThrow()
  }
})

test('工具发现接受额外工具和说明变化，但拒绝缺失、重复、参数及约束变化', () => {
  const schema = {
    type: 'object',
    properties: {
      prompt: { type: 'string', description: 'a' },
      description: { type: 'boolean' },
    },
    required: ['prompt'],
    additionalProperties: false,
  }
  const expected = { tools: [{ name: 'submit', schema }] }
  const tool = { name: 'submit', inputSchema: structuredClone(schema) }
  tool.inputSchema.properties.prompt.description = 'b'
  expect(() =>
    assertToolContract([tool, { name: 'extra' }], ['submit'], expected),
  ).not.toThrow()
  expect(() => assertToolContract([], ['submit'], expected)).toThrow(
    'MCP_REQUIRED_TOOL_MISSING',
  )
  expect(() => assertToolContract([tool, tool], ['submit'], expected)).toThrow(
    'MCP_TOOL_DUPLICATE',
  )
  tool.inputSchema.properties.description.type = 'string'
  expect(() => assertToolContract([tool], ['submit'], expected)).toThrow(
    'MCP_TOOL_SCHEMA_MISMATCH',
  )
  tool.inputSchema = { ...schema, required: [] }
  expect(() => assertToolContract([tool], ['submit'], expected)).toThrow(
    'MCP_TOOL_SCHEMA_MISMATCH',
  )
})
test('健康探测严格区分无 Key 与测试 Key，不把配置存在当作账户授权', () => {
  const response = {
    isError: false,
    structuredContent: {
      success: true,
      data: {
        configured: false,
        version: '1.2.3',
        status: 'unconfigured',
        storageAvailable: true,
        platform: 'mcp',
      },
    },
  }
  expect(() => assertHealth(response, false, '1.2.3')).not.toThrow()
  expect(() => assertHealth(response, true, '1.2.3')).toThrow(
    'MCP_KEY_INJECTION_FAILED',
  )
  expect(() => assertHealth(response, false, '1.2.4')).toThrow(
    'MCP_UNCONFIGURED_HEALTH_FAILED',
  )
  expect(() =>
    assertMissingKey({
      structuredContent: { data: { success: false, code: 'CONFIG_MISSING' } },
    }),
  ).not.toThrow()
  expect(() =>
    assertMissingKey({
      structuredContent: { data: { success: false, code: 'INVALID_API_KEY' } },
    }),
  ).toThrow('MCP_MISSING_KEY_CONTRACT_FAILED')
})
test('精确 npm 版本不存在、已弃用及摘要不匹配分别报告', async () => {
  await expect(
    resolvePublishedMcp(
      '1.2.3',
      async () => new Response(null, { status: 404 }),
    ),
  ).rejects.toMatchObject({ code: 'MCP_VERSION_NOT_FOUND' })
  await expect(
    resolvePublishedMcp('1.2.3', async () =>
      Response.json({
        name: 'metaontic-media-mcp',
        version: '1.2.3',
        deprecated: true,
      }),
    ),
  ).rejects.toMatchObject({ code: 'MCP_VERSION_DEPRECATED' })
  await expect(
    downloadPublishedMcp(
      { tarball: 'https://registry.npmjs.org/test', integrity: 'sha512-wrong' },
      async () => new Response('different'),
    ),
  ).rejects.toMatchObject({ code: 'MCP_INTEGRITY_MISMATCH' })
})

test('一次报告全部缺失工具和契约变化，仅输出安全的注册工具名', () => {
  const schema = { type: 'object', additionalProperties: false }
  const expected = { tools: ['a', 'b', 'c'].map((name) => ({ name, schema })) }
  try {
    assertToolContract(
      [
        { name: 'b', inputSchema: { type: 'string' } },
        { name: 'c', inputSchema: { type: 'number' } },
      ],
      ['a', 'b', 'c'],
      expected,
    )
    throw Error('应拒绝')
  } catch (error) {
    expect(error).toMatchObject({
      code: 'MCP_REQUIRED_TOOL_MISSING',
      details: { missingTools: ['a'], schemaMismatches: ['b', 'c'] },
    })
  }
})

test('真实 npm 探测保留无凭证代理和 CA，不继承真实 Token、npmrc 或代理密钥', () => {
  const source = {
    PATH: '/test/bin',
    HTTP_PROXY: 'http://proxy.example:8080',
    HTTPS_PROXY: 'https://user:secret@proxy.example/',
    npm_config_https_proxy: 'https://proxy.example/?token=secret',
    NO_PROXY: 'localhost,127.0.0.1',
    NODE_EXTRA_CA_CERTS: '/test/ca.pem',
    METAONTIC_API_KEY: 'existing-private-key',
    NPM_TOKEN: 'private-npm-token',
    npm_config_userconfig: '/private/.npmrc',
  }
  const online = mcpProbeEnvironment(
    '/test/cwd',
    'test-key',
    false,
    undefined,
    source,
  )
  expect(online).toMatchObject({
    HTTP_PROXY: source.HTTP_PROXY,
    NODE_EXTRA_CA_CERTS: source.NODE_EXTRA_CA_CERTS,
    NO_PROXY: source.NO_PROXY,
    METAONTIC_API_KEY: 'test-key',
    npm_config_userconfig: '/test/cwd/empty.npmrc',
    npm_config_registry: 'https://registry.npmjs.org/',
  })
  for (const k of ['HTTPS_PROXY', 'npm_config_https_proxy', 'NPM_TOKEN'])
    expect(online).not.toHaveProperty(k)
  const offline = mcpProbeEnvironment('/test/cwd', '', true, undefined, source)
  expect(offline).not.toHaveProperty('HTTP_PROXY')
  expect(offline.METAONTIC_API_KEY).toBe('')
})

test('构建表单校验展示结构而非固定文案，仍拒绝不安全字段和非 HTTPS 文档', () => {
  const schema = {
    title: '新的标题',
    description: '新的说明',
    docLabel: '帮助',
    docUrl: 'https://example.com/help',
    fields: [{ key: 'METAONTIC_API_KEY', type: 'password', required: true }],
  }
  expect(() => assertTokenPresentation(schema)).not.toThrow()
  expect(() => assertTokenPresentation({ ...schema, title: ' ' })).toThrow()
  expect(() =>
    assertTokenPresentation({ ...schema, docUrl: 'http://example.com' }),
  ).toThrow()
  expect(() =>
    assertTokenPresentation({
      ...schema,
      fields: [{ ...schema.fields[0], value: 'preset' }],
    }),
  ).toThrow()
})
