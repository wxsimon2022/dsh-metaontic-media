import assert from 'node:assert/strict'
import { load, JSON_SCHEMA } from 'js-yaml'
import {
  avatarFile,
  pluginFile,
  readConnectorIdentity,
  expertLayout,
  expertDependencies,
} from '../build/expert.mjs'

function localized(value) {
  assert.match(value.zh, /[一-鿿]/)
  assert.match(value.en, /[A-Za-z]/)
}

const expertVersionPattern =
  /^(0|[1-9]\d*)\.\d\.(0|[1-9]\d?)(?:-patch[1-9]\d*)?$/
export function validateExpertNameLength(value) {
  assert.equal(typeof value, 'string', '专家名称必须为字符串')
  assert(value.trim().length > 0, '专家名称不能为空')
  assert(Array.from(value).length <= 15, '专家名称不能超过 15 个字符')
}
function scan(file, bytes) {
  const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  assert(
    !/-----BEGIN .*PRIVATE KEY-----|sk-[a-z0-9_-]{20,}|(?:api[_-]?key|authorization|token)["']?\s*[:=]\s*["'][^"']{8,}["']|Bearer\s+[a-z0-9._-]{12,}/i.test(
      text,
    ),
    '疑似凭证 ' + file,
  )
  assert(
    !/\/(?:Users|home|private\/tmp|tmp)\/|[a-z]:[\\/]Users[\\/]|workspace:|@metaontic\/media-/i.test(
      text,
    ),
    '包含开发路径或内部模块 ' + file,
  )
  assert(!/\{\{|<%|\$\{[A-Z_][A-Z0-9_]*\}/.test(text), '存在未解析变量 ' + file)
  if (!file.endsWith('.mjs'))
    assert(!text.includes('${'), '存在未解析变量 ' + file)
}
function readSkill(read, spec) {
  const file = `skills/${spec.name}/SKILL.md`
  const text = read(file).toString()
  const match = /^---\r?\n([\s\S]+?)\r?\n---\r?\n([\s\S]*)$/.exec(text)
  assert(match, file + ' 缺少 frontmatter')
  const meta = load(match[1], { schema: JSON_SCHEMA })
  assert.equal(meta.name, spec.name)
  assert.equal(meta.author, 'MetaOntic')
  assert.match(meta.version, expertVersionPattern)
  for (const key of ['display_name', 'description_zh'])
    assert.match(meta[key], /[一-鿿]/)
  for (const key of ['display_name_en', 'description_en'])
    assert.match(meta[key], /[A-Za-z]/)
  assert(match[2].trim().length > 0, file + ' 正文为空')
  assert(
    !/npx|scripts\/(?:image-generate|index)\.mjs|fetch\(/i.test(text),
    file + ' 包含重复 MCP/CLI 实现',
  )
  return text
}
export function validateExpert(read, prompts, version, connector, id) {
  const { definition, agentFile, expertFiles, skillSpecs, skillPaths } =
    expertLayout(id)
  const brand = prompts[definition.brand]
  assert(
    brand && typeof prompts[definition.prompt] === 'string',
    '缺少统一专家品牌配置或提示词',
  )
  for (const file of expertFiles)
    if (file !== avatarFile) scan(file, read(file))
  const plugin = JSON.parse(read(pluginFile).toString())
  assert.equal(plugin.name, definition.packageId)
  assert.equal(plugin.plugin, plugin.name)
  assert.equal(plugin.version, version)
  assert.match(plugin.version, expertVersionPattern)
  assert.equal(plugin.expertType, 'agent')
  assert.equal(plugin.agentName, definition.id)
  assert.deepEqual(plugin.agents, ['./' + agentFile])
  assert.deepEqual(plugin.skills, skillPaths)
  assert.equal(plugin.categoryId, definition.categoryId)
  for (const name of [plugin.displayName.zh, plugin.displayName.en])
    validateExpertNameLength(name)
  assert.equal(plugin.description, brand.pluginDescription)
  assert.deepEqual(plugin.displayName, brand.displayName)
  assert.deepEqual(plugin.profession, brand.profession)
  assert.deepEqual(plugin.displayDescription, brand.description)
  assert.deepEqual(plugin.tags, brand.tags)
  assert.deepEqual(plugin.quickPrompts, brand.quickPrompts)
  assert.deepEqual(plugin.defaultInitPrompt, brand.quickPrompts[0])
  assert.match(plugin.description, /[A-Za-z]/)
  assert.match(plugin.author.name, /\S/)
  assert.match(plugin.author.email, /^[^@\s]+@[^@\s]+\.[^@\s]+$/)
  if (definition.connectors.length) {
    connector ??= readConnectorIdentity(definition.connectors[0])
    assert.equal(
      connector.source,
      connector.mcpServer,
      'Connector source 与 MCP Server 标识不一致',
    )
  }
  assert.deepEqual(
    plugin.dependencies,
    expertDependencies(definition, connector),
  )
  for (const name of ['tools', 'teamInfo']) assert(!Object.hasOwn(plugin, name))
  for (const group of [plugin.tags, plugin.quickPrompts]) {
    assert(Array.isArray(group) && group.length === 3)
    group.forEach(localized)
  }
  for (const key of [
    'displayName',
    'profession',
    'displayDescription',
    'defaultInitPrompt',
  ])
    localized(plugin[key])
  const length = Array.from(plugin.displayDescription.zh).length
  assert(length >= 40 && length <= 50, '专家中文描述须为 40 至 50 字')
  assert.equal(plugin.avatar, avatarFile)
  const png = read(avatarFile)
  assert(
    png.length <= 500000 &&
      png.subarray(0, 8).toString('hex') === '89504e470d0a1a0a' &&
      png.readUInt32BE(16) === 512 &&
      png.readUInt32BE(20) === 512 &&
      png.subarray(-8, -4).toString() === 'IEND',
    '专家头像无效',
  )
  const match = /^---\r?\n([\s\S]+?)\r?\n---\r?\n([\s\S]*)$/.exec(
    read(agentFile).toString(),
  )
  assert(match, '缺少 Agent 头部')
  const agent = load(match[1], { schema: JSON_SCHEMA })
  assert.deepEqual(Object.keys(agent).sort(), [
    'description',
    'displayName',
    'name',
    'profession',
    'skills',
  ])
  assert.equal(agent.name, plugin.agentName)
  assert.match(agent.description, /[A-Za-z]/)
  assert.deepEqual(agent.displayName, plugin.displayName)
  assert.deepEqual(agent.profession, plugin.profession)
  assert.deepEqual(
    agent.skills,
    skillSpecs.map((skill) => skill.name),
  )
  assert(
    !match[2].includes(prompts[definition.prompt]),
    'Agent 不得塞入整套领域正文',
  )
  assert.match(match[2], /namespace|命名空间/)
  assert.match(match[2], /Schema/)
  if (definition.capabilities.includes('image'))
    assert.match(match[2], /宿主声明的依赖授权机制/)
  assert(
    match[2].includes(brand.roleIdentity),
    'Agent 身份与统一品牌配置不一致',
  )
  assert(match[2].includes(brand.welcomeGuidance), '欢迎语展示规则缺失')
  assert(match[2].includes(brand.welcomeMessage), '欢迎语与统一品牌配置不一致')
  const packagedText = expertFiles
    .filter((file) => file !== avatarFile)
    .map((file) => read(file).toString())
    .join('\n')
  if (definition.capabilities.includes('teaching')) {
    assert.deepEqual(plugin.dependencies, {
      connectors: ['metaontic-education'],
    })
    assert(
      !/登录|登陆|API[ _-]?Key|授权表单|配置密钥|连接器管理|安装 Chrome|metaontic_generate/i.test(
        packagedText,
      ),
      '教育专家不得包含自然语言鉴权引导或未声明的直连工具',
    )
  }
  if (['copywriter', 'image-designer'].includes(definition.id)) {
    assert.deepEqual(plugin.dependencies, { connectors: ['metaontic-ai'] })
    assert(
      !/(?:填写|配置|录入|输入|粘贴|设置)\s*(?:API[ _-]?)?(?:Key\b|密钥|凭证)|[?&](?:aff|affiliate)=|\.mcp\.json|\$\{METAONTIC_API_KEY\}/i.test(
        packagedText,
      ),
      '媒体专家禁止手动鉴权引导、推广参数或内置 MCP 配置',
    )
  }
  for (const oldName of [
    'MetaOntic全能创作助手',
    'MetaOntic创作助手',
    'MetaOntic图文创作专家',
    'MetaOntic图文助手',
  ])
    assert(!packagedText.includes(oldName), '专家包残留旧展示名称 ' + oldName)
  for (const spec of skillSpecs) {
    assert(
      typeof prompts[spec.prompt] === 'string' && prompts[spec.prompt],
      '缺少公共技能提示词',
    )
    const skill = readSkill(read, spec)
    assert(
      skill.includes(prompts[spec.prompt]),
      spec.name + ' 未复用公共提示词',
    )
  }
}
