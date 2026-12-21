import assert from 'node:assert/strict'
import { load, JSON_SCHEMA } from 'js-yaml'
import {
  agentFile,
  avatarFile,
  expertFiles,
  pluginFile,
  skillDir,
} from '../build/expert.mjs'
import { validateSkill } from '../build/skill.mjs'

function localized(value) {
  assert.match(value.zh, /[一-鿿]/)
  assert.match(value.en, /[A-Za-z]/)
}
export function validateExpertNameLength(value) {
  assert.equal(typeof value, 'string', '专家名称必须为字符串')
  assert(value.trim().length > 0, '专家名称不能为空')
  assert(Array.from(value).length <= 15, '专家名称不能超过 15 个字符')
}
function validateProductName(value) {
  assert.deepEqual(value, { zh: 'MetaOntic创作助手', en: 'MetaOntic AI' })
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
    '包含开发路径 ' + file,
  )
  // 打包后的 JS 存在正常模板字符串，单独检查构建占位符。
  assert(!/\{\{|<%|\$\{[A-Z_][A-Z0-9_]*\}/.test(text), '存在未解析变量 ' + file)
  if (!file.endsWith('.mjs'))
    assert(!text.includes('${'), '存在未解析变量 ' + file)
}
export function validateExpert(read, prompt, version) {
  for (const f of expertFiles) if (f !== avatarFile) scan(f, read(f))
  const plugin = JSON.parse(read(pluginFile).toString())
  assert.equal(plugin.name, 'metaontic-creator')
  assert.equal(plugin.plugin, plugin.name)
  assert.equal(plugin.version, version)
  assert.match(plugin.version, /^\d+\.\d+\.\d+$/)
  assert.equal(plugin.expertType, 'agent')
  assert.equal(plugin.agentName, 'copywriter')
  assert.deepEqual(plugin.agents, ['./' + agentFile])
  assert.deepEqual(plugin.skills, ['./' + skillDir])
  assert.equal(plugin.categoryId, '06-ContentCreative')
  for (const name of [plugin.displayName.zh, plugin.displayName.en]) {
    validateExpertNameLength(name)
  }
  validateProductName(plugin.displayName)
  assert.match(plugin.description, /[A-Za-z]/)
  assert.match(plugin.author.name, /\S/)
  assert.match(plugin.author.email, /^[^@\s]+@[^@\s]+\.[^@\s]+$/)
  assert.deepEqual(plugin.dependencies, { connectors: ['metaontic-ai'] })
  for (const field of ['tools', 'teamInfo'])
    assert(!Object.hasOwn(plugin, field))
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
  assert.deepEqual(plugin.defaultInitPrompt, plugin.quickPrompts[0])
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
  const match = /^---\r?\n([\s\S]+?)\r?\n---\r?\n([\s\S]+)$/.exec(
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
  const skill = read(skillDir + '/SKILL.md').toString()
  const meta = validateSkill(skill)
  assert.deepEqual(agent.skills, [meta.name])
  assert.equal(plugin.skills[0], './skills/' + meta.name)
  assert.equal(meta.author, plugin.author.name)
  assert(
    prompt && match[2].includes(prompt) && skill.includes(prompt),
    '创作规则不一致',
  )
}
