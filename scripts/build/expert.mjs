import assert from 'node:assert/strict'
import {
  copyFileSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { load, JSON_SCHEMA } from 'js-yaml'
import { metadata } from './manifest.mjs'

const root = resolve(import.meta.dirname, '../..')
const source = join(root, 'apps/workbuddy/experts/copywriter')
export const expertDist = join(root, 'dist/workbuddy/expert')
export const pluginFile = '.codebuddy-plugin/plugin.json'
export const agentFile = 'agents/copywriter.md'
export const avatarFile = 'avatars/expert.png'
export const skillSpecs = [
  {
    name: 'article-writing',
    template: 'skills/article-writing.md',
    prompt: 'articleWritingPrompt',
  },
  {
    name: 'image-creation',
    template: 'skills/image-creation.md',
    prompt: 'imageCreationPrompt',
  },
  {
    name: 'article-illustration',
    template: 'skills/article-illustration.md',
    prompt: 'articleIllustrationPrompt',
  },
]
export const skillPaths = skillSpecs.map((skill) => './skills/' + skill.name)
export const expertFiles = [
  pluginFile,
  agentFile,
  'README.md',
  avatarFile,
  ...skillSpecs.map((skill) => 'skills/' + skill.name + '/SKILL.md'),
].sort()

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

export function readConnectorIdentity() {
  const meta = JSON.parse(
    readFileSync(
      join(root, 'apps/workbuddy/connector/connector-meta.json'),
      'utf8',
    ),
  )
  const connection = JSON.parse(
    readFileSync(join(root, 'apps/workbuddy/connector/mcp.json'), 'utf8'),
  )
  assert.equal(typeof meta.source, 'string', 'Connector source 缺失')
  assert(
    Object.hasOwn(connection.mcpServers, meta.source),
    'MCP Server 标识与 Connector source 不一致',
  )
  return { source: meta.source, mcpServer: meta.source }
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

export async function buildExpert(output = expertDist, { version } = {}) {
  const prompts = await import('../../packages/prompts/dist/index.js')
  const brand = prompts.copywriterBrand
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
  const connector = readConnectorIdentity()
  assert.deepEqual(plugin.dependencies, { connectors: [connector.source] })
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
  assert.equal(process.argv.length, 2, 'Expert 构建不接受额外参数')
  await buildExpert()
}
