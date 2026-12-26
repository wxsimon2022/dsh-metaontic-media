import assert from 'node:assert/strict'
import {
  copyFileSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { load, JSON_SCHEMA } from 'js-yaml'
import {
  defaultExpertId,
  educationConnectorId,
  root,
  expertDefinition,
  expertSource,
  expertOutput,
  connectorSource,
  productId,
} from './products.mjs'
import { metadata } from './manifest.mjs'
import {
  assertTokenPresentation,
  renderConnectorConfig,
} from './connector-config.mjs'

export const expertDist = expertOutput()
export const pluginFile = '.codebuddy-plugin/plugin.json'
export const inlineMcpFile = '.mcp.json'

export const avatarFile = 'avatars/expert.png'
export function expertLayout(id = defaultExpertId) {
  const definition = expertDefinition(id)
  const agentFile = 'agents/' + id + '.md'
  const skillSpecs = definition.skills.map((skill) => ({
    ...skill,
    template: 'skills/' + skill.name + '.md',
  }))
  const skillPaths = skillSpecs.map((skill) => './skills/' + skill.name)
  const expertFiles = [
    pluginFile,
    ...(definition.workbuddyMcpVersion ? [inlineMcpFile] : []),
    agentFile,
    'README.md',
    avatarFile,
    ...skillSpecs.map((skill) => 'skills/' + skill.name + '/SKILL.md'),
  ].sort()
  return { definition, agentFile, skillSpecs, skillPaths, expertFiles }
}
// 兼容老产品的补丁包和历史调用者。
export const { agentFile, skillSpecs, skillPaths, expertFiles } = expertLayout()

export function renderAgent(sourceText, brand) {
  const match = /^---\r?\n([\s\S]+?)\r?\n---\r?\n([\s\S]*)$/.exec(sourceText)
  assert(match, 'Agent frontmatter 缺失')
  const agentMeta = load(match[1], { schema: JSON_SCHEMA })
  agentMeta.description = brand.pluginDescription
  agentMeta.displayName = brand.displayName
  agentMeta.profession = brand.profession
  const body = match[2]
  assert.equal(body.split('{{BRAND_ROLE_IDENTITY}}').length, 2)
  assert.equal(body.split('{{BRAND_WELCOME_GUIDANCE}}').length, 2)
  assert.equal(body.split('{{BRAND_WELCOME_MESSAGE}}').length, 2)
  const rendered = body
    .replace('{{BRAND_ROLE_IDENTITY}}', brand.roleIdentity)
    .replace('{{BRAND_WELCOME_GUIDANCE}}', brand.welcomeGuidance)
    .replace('{{BRAND_WELCOME_MESSAGE}}', brand.welcomeMessage)
  assert(!/\{\{|<%/.test(rendered), 'Agent 模板未解析')
  return `---\n${JSON.stringify(agentMeta, null, 2)}\n---\n${rendered}`
}

export function readConnectorIdentity(id = expertDefinition().connectors[0]) {
  if (id === educationConnectorId) {
    const meta = JSON.parse(
      readFileSync(
        join(root, 'apps/workbuddy/connectors', id, 'connector-meta.json'),
        'utf8',
      ),
    )
    assert.equal(meta.source, id)
    assert.equal(meta.auth_mode, 'token')
    return { source: meta.source, mcpServer: id }
  }
  const meta = JSON.parse(
    readFileSync(join(connectorSource(id), 'connector-meta.json'), 'utf8'),
  )
  const connection = JSON.parse(
    readFileSync(join(connectorSource(id), 'mcp.json'), 'utf8'),
  )
  assert.equal(typeof meta.source, 'string', 'Connector source 缺失')
  assert(
    Object.hasOwn(connection.mcpServers, meta.source),
    'MCP Server 标识与 Connector source 不一致',
  )
  return { source: meta.source, mcpServer: meta.source }
}

// 专家仅内置启动配置，复用 Connector 的精确版本启动协议和安全凭证表单。
export function expertDependencies(definition, connector) {
  if (!definition.connectors.length) return undefined
  return definition.workbuddyMcpVersion
    ? { mcpServers: './' + inlineMcpFile }
    : { connectors: [connector.source] }
}

export function inlineExpertMcpConfig(definition) {
  assert(definition.workbuddyMcpVersion, '缺少内置 MCP 精确版本')
  const id = definition.connectors[0]
  const source = connectorSource(id)
  const config = JSON.parse(
    renderConnectorConfig(
      readFileSync(join(source, 'mcp.json'), 'utf8'),
      definition.workbuddyMcpVersion,
      id,
    ),
  )
  const meta = JSON.parse(
    readFileSync(join(source, 'connector-meta.json'), 'utf8'),
  )
  const tokenSchema = JSON.parse(
    readFileSync(join(source, 'token-schema.json'), 'utf8'),
  )
  assert.equal(meta.auth_mode, 'token')
  assertTokenPresentation(tokenSchema)
  config.mcpServers[id]['x-workbuddy'] = {
    displayName: { zh: meta.name_zh, en: meta.name_en },
    description: { zh: meta.description_zh, en: meta.description_en },
    icon: './' + avatarFile,
    auth: { type: 'token', tokenSchema },
  }
  return config
}

function renderSkill(template, prompt, version) {
  assert(template.split('{{PROMPT}}').length === 2, '技能提示词插槽必须唯一')
  assert(!template.includes('{{VERSION}}') || version, '技能缺少版本')
  const rendered = template
    .replace('{{VERSION}}', version)
    .replace('{{PROMPT}}', () => prompt.trim())
  assert(!/\{\{|<%/.test(rendered), '技能模板未解析')
  const match = /^---\r?\n([\s\S]+?)\r?\n---\r?\n([\s\S]*)$/.exec(rendered)
  assert(match, '专家技能缺少 frontmatter')
  const meta = load(match[1], { schema: JSON_SCHEMA })
  assert.equal(meta.name, template.match(/^name: (.+)$/m)?.[1])
  assert(meta.display_name && meta.display_name_en)
  assert(meta.description_zh && meta.description_en)
  return rendered
}

// 专家 ZIP 不消费类型声明。每次独立命令从源码生成内存快照，不清空共享 dist。
export async function loadExpertPrompts() {
  const { build } = await import('esbuild')
  const { outputFiles } = await build({
    entryPoints: [
      fileURLToPath(
        new URL('../../packages/prompts/src/index.ts', import.meta.url),
      ),
    ],
    format: 'esm',
    platform: 'node',
    target: 'node22',
    loader: { '.md': 'text' },
    bundle: true,
    write: false,
  })
  const source = Buffer.from(outputFiles[0].contents).toString('base64')
  return import('data:text/javascript;base64,' + source)
}

export async function buildExpert(
  output,
  { version, id = defaultExpertId, prompts } = {},
) {
  const { definition, agentFile, skillSpecs, skillPaths } = expertLayout(id)
  output ??= expertOutput(id)
  const source = expertSource(id)
  prompts ??= await import('../../packages/prompts/dist/index.js')
  const brand = prompts[definition.brand]
  assert(
    brand && typeof prompts[definition.prompt] === 'string',
    '专家提示词或品牌未注册',
  )
  const plugin = JSON.parse(readFileSync(join(source, pluginFile), 'utf8'))
  plugin.version = version ?? metadata('workbuddy').version
  plugin.description = brand.pluginDescription
  plugin.displayName = brand.displayName
  plugin.profession = brand.profession
  plugin.displayDescription = brand.description
  plugin.defaultInitPrompt = brand.quickPrompts[0]
  plugin.tags = brand.tags
  plugin.quickPrompts = brand.quickPrompts
  assert.deepEqual(plugin.skills, skillPaths, 'Expert 技能目录声明不一致')
  assert.equal(plugin.name, definition.packageId)
  assert.equal(plugin.categoryId, definition.categoryId)
  assert.deepEqual(plugin.agents, ['./' + agentFile])
  assert.equal(plugin.agentName, id)
  const connector = definition.connectors.length
    ? readConnectorIdentity(definition.connectors[0])
    : undefined
  assert.deepEqual(
    plugin.dependencies,
    expertDependencies(definition, connector),
  )
  const agent = renderAgent(
    readFileSync(join(source, agentFile), 'utf8'),
    brand,
  )
  const agentMatch = /^---\r?\n([\s\S]+?)\r?\n---\r?\n/.exec(agent)
  assert(agentMatch, 'Agent frontmatter 缺失')
  const agentMeta = load(agentMatch[1], { schema: JSON_SCHEMA })
  assert.deepEqual(
    agentMeta.skills,
    skillSpecs.map((skill) => skill.name),
  )

  rmSync(output, { recursive: true, force: true })
  const generated = new Map([
    [pluginFile, JSON.stringify(plugin, null, 2) + '\n'],
    [agentFile, agent],
    ['README.md', readFileSync(join(source, 'README.md'), 'utf8')],
  ])
  if (definition.workbuddyMcpVersion)
    generated.set(
      inlineMcpFile,
      JSON.stringify(inlineExpertMcpConfig(definition), null, 2) + '\n',
    )
  for (const skill of skillSpecs) {
    const prompt = prompts[skill.prompt]
    assert(typeof prompt === 'string' && prompt.length, '公共技能规则缺失')
    const template = readFileSync(join(source, skill.template), 'utf8')
    generated.set(
      'skills/' + skill.name + '/SKILL.md',
      renderSkill(template, prompt, plugin.version),
    )
  }
  for (const path of [...generated.keys(), avatarFile])
    mkdirSync(dirname(join(output, path)), { recursive: true })
  for (const [path, content] of generated)
    writeFileSync(join(output, path), content)
  copyFileSync(join(source, 'assets/expert.png'), join(output, avatarFile))
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  await buildExpert(undefined, {
    id: productId(process.argv.slice(2), 'expert'),
    prompts: await loadExpertPrompts(),
  })
}
