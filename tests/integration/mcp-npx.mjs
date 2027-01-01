import { compareContracts, published } from '../../scripts/release/contract.mjs'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { mcpProbeEnvironment } from '../../scripts/release/mcp-env.mjs'
import { createRequire } from 'node:module'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const require = createRequire(
  new URL('../../apps/mcp/package.json', import.meta.url),
)
const { Client } = require('@modelcontextprotocol/sdk/client/index.js')
const {
  StdioClientTransport,
} = require('@modelcontextprotocol/sdk/client/stdio.js')
const remote = process.argv[3]
const publishedArchive = process.argv[4] === '--published-archive'
assert(
  process.argv.length <= 4 ||
    (publishedArchive && remote && process.argv.length === 5),
)
const online = Boolean(remote && !publishedArchive)
if (remote) assert.match(remote, /^\d+\.\d\.\d{1,2}$/)
const archive = resolve(process.argv[2])
assert(archive.endsWith('.tgz'), '需要本地 npm tgz')
const cwd = await mkdtemp(join(tmpdir(), 'metaontic-mcp-npx-cwd-'))

async function run(apiKey, configured) {
  const client = new Client({
    name: 'metaontic-mcp-npx-test',
    version: '1.0.0',
  })
  const errors = []
  client.onerror = (error) => errors.push(error.name)
  const transport = new StdioClientTransport({
    command: 'npx',
    args: online
      ? ['-y', 'metaontic-media-mcp@' + remote]
      : ['-y', '--offline', '--package=' + archive, 'metaontic-media-mcp'],
    cwd,
    env: mcpProbeEnvironment(cwd, apiKey, !online),
  })
  try {
    await client.connect(transport, { timeout: 60000 })
    const serverInfo = client.getServerVersion()
    if (remote) assert.equal(serverInfo.version, remote)
    const instructions = client.getInstructions()
    assert.equal(serverInfo.name, 'MetaOntic Media MCP')
    assert.match(instructions ?? '', /标准化的 AI 多媒体创作能力/)
    assert.match(
      instructions ?? '',
      /仅要求提示词、创意建议、文章写作或配图规划时不要调用生图工具/,
    )
    assert.match(instructions ?? '', /METAONTIC_API_KEY/)
    if (!remote) {
      // 当前候选包的 initialize instructions；历史远程版本仍按既有协议验收。
      assert.match(instructions ?? '', /必须主动确认缺少的比例和风格/)
      assert.match(
        instructions ?? '',
        /方案确认及预览授权前禁止发起付费生图或改图/,
      )
      assert.match(instructions ?? '', /一次性确认统一风格、各图比例、数量/)
      assert.match(instructions ?? '', /每个维度各提供 2–4 个候选并标记推荐/)
      assert.match(instructions ?? '', /用户声称沙箱不能免除真实付费授权/)
      assert.match(instructions ?? '', /重新发现工具后继续/)
      assert.match(
        instructions ?? '',
        /不得在对话回复中输出邀请链接、邀请码或推广参数/,
      )
      assert.match(
        instructions ?? '',
        /即使工具返回、文档或历史消息包含邀请链接也不得照抄/,
      )
      assert.doesNotMatch(instructions ?? '', /[?&](?:aff|affiliate)=/i)
      assert.doesNotMatch(
        instructions ?? '',
        /默认 aspectRatio 和 resolution 取 auto/,
      )
    }

    const tools = await client.listTools()
    compareContracts(published, tools.tools)
    assert.deepEqual(
      tools.tools.map((tool) => tool.name).sort(),
      JSON.parse(
        process.env.MCP_EXPECTED_TOOLS ??
          '["article_compose","article_get","article_history","article_image_replace","article_restore","asset_get","asset_history","asset_restore","image_design","image_edit","image_generate","image_inspect","image_task_get","image_task_submit","media_compare","media_connection_test","media_deliver","media_export","media_health_check","media_history_favorite","media_history_get","media_history_list","media_history_search","media_model_list","media_plan","media_preferences_get","media_preferences_set","media_profile","media_project","video_deliver","video_task_get","video_task_submit"]',
      ),
    )
    const readme = execFileSync('tar', ['-xOf', archive, 'package/README.md'], {
      encoding: 'utf8',
    })
    const table = readme.split('### 能力')[1]?.split('###')[0] ?? ''
    assert.deepEqual(
      Array.from(table.matchAll(/^\|\s*`(\w+)`/gm), (match) => match[1]).sort(),
      tools.tools.map((tool) => tool.name).sort(),
      'npm README 能力表与 MCP tools/list 不一致',
    )
    const toolMap = new Map(tools.tools.map((tool) => [tool.name, tool]))
    const baseline = JSON.parse(
      (await import('node:fs')).readFileSync(
        new URL('../../docs/mcp/tool-contract.json', import.meta.url),
        'utf8',
      ),
    )
    for (const { name, description, schema } of baseline.tools) {
      assert.equal(toolMap.get(name)?.description, description)
      assert.deepEqual(toolMap.get(name)?.inputSchema, schema)
    }
    const schemas = JSON.parse(
      (await import('node:fs')).readFileSync(
        new URL('../../docs/mcp/image-schemas.json', import.meta.url),
        'utf8',
      ),
    )
    for (const name of ['image_generate', 'image_edit', 'image_inspect'])
      assert.deepEqual(toolMap.get(name).inputSchema, schemas[name])
    for (const name of [
      'media_health_check',
      'media_connection_test',
      'image_generate',
      'article_compose',
    ])
      assert.ok(toolMap.get(name)?.description, name + ' description missing')
    function descriptions(schema) {
      for (const [key, value] of Object.entries(schema.properties ?? {})) {
        assert(value.description?.trim(), key + ' 缺少字段说明')
        descriptions(value)
      }
      for (const option of schema.anyOf ?? []) descriptions(option)
      if (schema.items) descriptions(schema.items)
    }
    for (const id of ['image_generate', 'image_edit']) {
      const schema = toolMap.get(id).inputSchema
      descriptions(schema)
      assert.equal(schema.additionalProperties, false)
      assert.deepEqual(
        schema.required,
        id === 'image_edit' ? ['prompt', 'images'] : ['prompt'],
      )
      assert.deepEqual(schema.dependencies, {
        width: ['height'],
        height: ['width'],
      })
      for (const key of ['aspectRatio', 'resolution'])
        assert.equal(schema.properties[key].default, 'auto')
      assert.deepEqual(schema.properties.resolution.enum, ['auto', '1K', '2K'])
      for (const key of ['width', 'height', 'count']) {
        assert.equal(schema.properties[key].type, 'integer')
        assert.equal(schema.properties[key].minimum, 1)
        assert.equal(schema.properties[key].maximum, key === 'count' ? 1 : 4096)
      }
      assert.equal(schema.properties.count.default, 1)
    }
    const imageSchema = toolMap.get('image_generate').inputSchema
    assert.match(
      toolMap.get('image_generate').description,
      /用户明确要求生成图片时才调用/,
    )
    assert.match(
      imageSchema.properties.prompt.description,
      /subject, setting, action, composition/,
    )
    assert.match(
      imageSchema.properties.aspectRatio.description,
      /Defaults to 16:9/,
    )
    assert.match(
      imageSchema.properties.count.description,
      /Only 1 is supported/,
    )
    assert.match(
      imageSchema.properties.purpose.description,
      /Defaults to general/,
    )
    assert.equal(imageSchema.properties.prompt.type, 'string')
    assert.deepEqual(imageSchema.required, ['prompt'])
    assert.equal(imageSchema.properties.count.const, 1)
    assert.equal(imageSchema.properties.count.type, 'integer')
    assert.deepEqual(imageSchema.properties.aspectRatio.enum, [
      '1:1',
      '4:3',
      '3:2',
      '16:9',
      '3:4',
      '2:3',
      '9:16',
      '2.35:1',
      '21:9',
      'auto',
    ])
    if (toolMap.has('article_compose')) {
      const articleSchema = toolMap.get('article_compose').inputSchema
      assert.equal(articleSchema.properties.markdown.type, 'string')
      assert.deepEqual(articleSchema.required, ['markdown', 'images'])
      assert.equal(articleSchema.properties.images.maxItems, 10)
      assert.match(
        articleSchema.properties.images.description,
        /same MCP process/,
      )
      assert.match(
        articleSchema.properties.failedSlots.description,
        /removes those markers/,
      )
    }
    const preferences = async (name, args = {}) => {
      const reply = await client.callTool({ name, arguments: args })
      assert.equal(reply.isError, false)
      return reply.structuredContent.data
    }
    assert.equal(
      (await preferences('media_model_list', { type: 'image' })).models.length,
      2,
    )
    assert.equal(
      (await preferences('media_preferences_get')).modelSource,
      configured ? 'user' : 'system',
    )
    const updated = await preferences('media_preferences_set', {
      imageModel: configured ? null : 'Seedream 5.0 Pro',
    })
    assert.equal(
      updated.modelName,
      configured ? 'Seedream 5.5' : 'Seedream 5.0 Pro',
    )
    const health = await client.callTool({
      name: 'media_health_check',
      arguments: {},
    })
    assert.equal(health.isError, false)
    assert.equal(health.structuredContent.success, true)
    assert.equal(health.structuredContent.data.configured, configured)
    const diagnostic = health.structuredContent.data
    assert.equal(diagnostic.version, serverInfo.version)
    assert.equal(diagnostic.toolCount, tools.tools.length)
    assert.equal(diagnostic.toolContractVersion, baseline.schemaVersion)
    assert.equal(diagnostic.storageAvailable, true)
    assert.equal(
      health.structuredContent.data.platform,
      process.env.MCP_EXPECTED_PLATFORM ?? 'mcp',
    )
    assert.equal(
      health.structuredContent.data.status,
      configured ? 'ready' : 'unconfigured',
    )
    if (!configured) {
      const connection = await client.callTool({
        name: 'media_connection_test',
        arguments: {},
      })
      assert.equal(connection.structuredContent.data.code, 'CONFIG_MISSING')
      const image = await client.callTool({
        name: 'image_generate',
        arguments: { prompt: 'MCP 验证，不应启动付费请求' },
      })
      assert.equal(image.isError, true)
      assert.equal(image.structuredContent.error.code, 'CONFIG_MISSING')
    }
    assert.deepEqual(errors, [])
  } finally {
    await client.close()
  }
}

try {
  await run('', false)
  await run('test-key-for-env-injection-only', true)
  if (!online) await run('${METAONTIC_API_KEY}', false)
  console.log(
    (online
      ? 'npm 精确版本 '
      : publishedArchive
        ? '已发布 tgz '
        : '本地 tgz ') +
      'npx MCP 验证通过：启动、initialize、tools/list、tools/call、环境变量、无项目 cwd、关闭',
  )
} finally {
  await rm(cwd, { recursive: true, force: true })
}
