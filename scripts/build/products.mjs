import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

export const root = resolve(import.meta.dirname, '../..')
export const defaultExpertId = 'copywriter'
// 教育连接器有独立的 npm 包和发版流程，不进入媒体连接器的构建目标。
export const educationConnectorId = 'metaontic-education'
export const defaultConnectorId = 'metaontic-ai'
const idPattern = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/
const identifier = /^[A-Za-z][A-Za-z0-9]*$/
const json = (file) => JSON.parse(readFileSync(file, 'utf8'))

function index(rows, field, pattern) {
  assert(Array.isArray(rows) && rows.length, '产品注册表不能为空')
  const values = rows.map((row) => row[field])
  for (const value of values) assert.match(value, pattern)
  assert.equal(new Set(values).size, values.length, '重复标识 ' + field)
  return new Map(rows.map((row) => [row[field], row]))
}

export function readProducts(base = root) {
  const experts = json(join(base, 'packages/prompts/experts.json'))
  const connectors = json(join(base, 'apps/workbuddy/connectors/registry.json'))
  const expertMap = index(experts, 'id', idPattern)
  const connectorMap = index(connectors, 'id', idPattern)
  const mediaConnectors = new Map(connectorMap)
  assert(mediaConnectors.delete(educationConnectorId), '缺少教育连接器登记')
  index(experts, 'packageId', idPattern)
  assert(expertMap.has(defaultExpertId) && connectorMap.has(defaultConnectorId))
  const tools = new Set(
    json(join(base, 'docs/mcp/tool-contract.json')).tools.map(
      (tool) => tool.name,
    ),
  )
  for (const connector of connectors) {
    // 当前只支持已验收的共享 stdio MCP；新增传输和供应商必须显式实现适配器。
    assert.equal(connector.transport, 'stdio')
    const dir = join(base, 'apps/workbuddy/connectors', connector.id)
    const meta = json(join(dir, 'connector-meta.json'))
    assert.equal(meta.source, connector.id)
    // 教育连接器在独立打包时按精确版本生成 mcp.json。
    if (connector.id === educationConnectorId) {
      assert.equal(connector.npmPackage, 'metaontic-education-mcp')
      assert.equal(meta.auth_mode, 'token')
      json(join(dir, 'token-schema.json'))
      continue
    }
    assert.equal(connector.npmPackage, 'metaontic-media-mcp')
    const config = json(join(dir, 'mcp.json'))
    assert.deepEqual(Object.keys(config.mcpServers), [connector.id])
  }
  assert.equal(
    expertMap.get(defaultExpertId).packageId,
    'metaontic-creator',
    '旧专家公开 ID 不得变更',
  )
  for (const expert of experts) {
    assert(
      !['index', 'client', 'icon', 'package', 'locale'].includes(expert.id),
      'DSH 子入口名称冲突',
    )
    assert.notEqual(expert.packageId, 'dsh-metaontic-media', 'DSH 插件标识冲突')
    assert.match(expert.brand, identifier)
    assert.match(expert.prompt, identifier)
    assert(typeof expert.categoryId === 'string' && expert.categoryId)
    index(expert.skills, 'name', idPattern)
    for (const skill of expert.skills) assert.match(skill.prompt, identifier)
    // 教学与媒体分别校验依赖，不能混用。
    const teaching =
      Array.isArray(expert.capabilities) &&
      expert.capabilities.includes('teaching')
    if (teaching) {
      assert.notEqual(expert.id, defaultExpertId, '默认专家保留市场连接器依赖')
      assert.notEqual(
        expert.id,
        'image-designer',
        '图片设计师保留市场连接器依赖',
      )
      assert.deepEqual(
        expert.connectors,
        [educationConnectorId],
        '备课专家必须绑定教育连接器',
      )
      assert.deepEqual(expert.requiredTools, [], '备课专家不依赖媒体工具')
      assert(
        !Object.hasOwn(expert, 'workbuddyMcpVersion'),
        '备课专家不得内置 MCP',
      )
    }
    for (const [field, allowed] of [
      ['connectors', teaching ? connectorMap : mediaConnectors],
      ['requiredTools', tools],
      [
        'capabilities',
        new Set(teaching ? ['teaching'] : ['article', 'image', 'video']),
      ],
    ]) {
      const values = expert[field]
      assert(
        Array.isArray(values) &&
          (values.length || (teaching && field !== 'capabilities')) &&
          new Set(values).size === values.length,
        '无效声明 ' + field,
      )
      for (const value of values)
        assert(allowed.has(value), '未知 ' + field + ': ' + value)
    }
    // 工具组是按意图的验收清单，不是运行时权限过滤。
    const groups = expert.toolGroups
    assert(
      groups && typeof groups === 'object' && !Array.isArray(groups),
      '缺少 toolGroups',
    )
    assert.deepEqual(groups['text-only'], [], '纯文字工具组必须为空')
    const grouped = new Set()
    for (const [intent, names] of Object.entries(groups)) {
      assert.match(intent, idPattern)
      assert(
        Array.isArray(names) &&
          (intent === 'text-only' || names.length > 0) &&
          new Set(names).size === names.length,
        '无效工具组 ' + intent,
      )
      for (const name of names) {
        assert(tools.has(name), '未知 toolGroups 工具: ' + name)
        if (name.startsWith('article_'))
          assert(expert.capabilities.includes('article'), '工具组超出文章能力')
        if (name.startsWith('video_'))
          assert(expert.capabilities.includes('video'), '工具组超出视频能力')
        if (name.startsWith('image_'))
          assert(expert.capabilities.includes('image'), '工具组超出图片能力')
        grouped.add(name)
      }
    }
    assert.deepEqual(
      [...grouped].sort(),
      [...expert.requiredTools].sort(),
      'toolGroups 与 requiredTools 不一致',
    )
    // 媒体专家仅支持单连接器依赖。
    if (!teaching) assert.equal(expert.connectors.length, 1)
    assert(
      !Object.hasOwn(expert, 'workbuddyMcpVersion'),
      '市场专家不得内置 MCP',
    )
    if ([defaultExpertId, 'image-designer'].includes(expert.id))
      assert.deepEqual(
        expert.connectors,
        [defaultConnectorId],
        '媒体专家必须绑定 MetaOntic AI 市场连接器',
      )
  }
  return { experts: expertMap, connectors: connectorMap, mediaConnectors }
}
export const products = readProducts()
export function expertDefinition(id = defaultExpertId, registry = products) {
  assert(registry.experts.has(id), '未知 Expert: ' + id)
  return registry.experts.get(id)
}
export function connectorDefinition(
  id = defaultConnectorId,
  registry = products,
) {
  assert(registry.connectors.has(id), '未知 Connector: ' + id)
  return registry.connectors.get(id)
}
export function mediaConnectorDefinition(id = defaultConnectorId) {
  assert(products.mediaConnectors.has(id), '未知媒体 Connector: ' + id)
  return connectorDefinition(id)
}
export const expertSource = (id = defaultExpertId) =>
  join(root, 'apps/workbuddy/experts', expertDefinition(id).id)
export const connectorSource = (id = defaultConnectorId) =>
  join(root, 'apps/workbuddy/connectors', connectorDefinition(id).id)

// 所有产品（含默认别名）均在自己的目录内构建。
export const expertOutput = (id = defaultExpertId) =>
  join(root, 'dist/workbuddy/experts', expertDefinition(id).id)
export const connectorOutput = (id = defaultConnectorId) =>
  join(root, 'dist/workbuddy/connectors', connectorDefinition(id).id)
export function productId(args, type) {
  const flags = args.filter((arg) => arg !== '--')
  assert(
    flags.length <= 1 && flags.every((arg) => arg.startsWith('--id=')),
    '仅接受 --id=<产品 ID>',
  )
  const id = flags[0]?.slice(5)
  if (flags.length) assert(id, '--id 不能为空')
  return (
    type === 'expert' ? expertDefinition(id) : mediaConnectorDefinition(id)
  ).id
}
