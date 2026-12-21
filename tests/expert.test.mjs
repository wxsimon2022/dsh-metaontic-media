import { test, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { copywriterPrompt } from '@metaontic/media-prompts'
import { renderSkill } from '../scripts/build/skill.mjs'
import {
  agentFile,
  avatarFile,
  pluginFile,
  skillDir,
} from '../scripts/build/expert.mjs'
import {
  validateExpert,
  validateExpertNameLength,
} from '../scripts/release/validate-expert.mjs'

const source = 'apps/workbuddy/experts/copywriter/'
const read = (path) => readFileSync(source + path, 'utf8')
const { version } = JSON.parse(readFileSync('package.json', 'utf8'))
const plugin = { ...JSON.parse(read(pluginFile)), version }
const agent = read(agentFile).replace('{{COPYWRITER}}', () => copywriterPrompt)
const files = {
  [agentFile]: Buffer.from(agent),
  [avatarFile]: readFileSync(source + 'assets/expert.png'),
  [pluginFile]: Buffer.from(JSON.stringify(plugin)),
  [skillDir + '/SKILL.md']: Buffer.from(renderSkill(copywriterPrompt)),
  'README.md': Buffer.from(read('README.md')),
}
function check(changes = {}) {
  const input = { ...files, ...changes }
  validateExpert(
    (path) => input[path] ?? Buffer.from('测试资源'),
    copywriterPrompt,
    version,
  )
}
test('专家无需连接器即可加载公共规则和媒体技能', () => check())
test('专家实际生图仅允许使用 MetaOntic AI Connector 工具', () => {
  expect(agent).toContain(
    '必须调用 WorkBuddy Connector `metaontic-ai` 提供的 `image_generate` 工具',
  )
  expect(agent).toContain('禁止调用随附 Skill 的本地脚本')
})
test.each([
  { author: {} },
  { displayDescription: { zh: '过短', en: 'Too short' } },
  { quickPrompts: plugin.quickPrompts.slice(1) },
  { tags: [] },
  { plugin: 'other' },
  { agentName: 'other' },
  { skills: ['../other'] },
  { agents: ['./agents/extra.md'] },
  { defaultInitPrompt: plugin.quickPrompts[1] },
  { dependencies: { connectors: ['other-connector'] } },
  { avatar: 'missing.png' },
  { expertType: 'team' },
])('拒绝无效专家清单 #%#', (change) => {
  expect(() =>
    check({
      [pluginFile]: Buffer.from(JSON.stringify({ ...plugin, ...change })),
    }),
  ).toThrow()
})
test.each([
  [agentFile, agent.replace('name: copywriter', 'name: other')],
  [agentFile, agent.replace('skills:', 'tools: [Read]\nskills:')],
  [agentFile, agent.replace(copywriterPrompt, '')],
  [agentFile, agent.replace('  - metaontic-media', '  - other')],
  [avatarFile, 'broken'],
  ['README.md', '{{UNKNOWN}}'],
  ['README.md', '/Users/test/project'],
  ['README.md', 'sk-' + 'x'.repeat(24)],
])('拒绝损坏资源或敏感信息 #%#', (file, text) => {
  expect(() => check({ [file]: Buffer.from(text) })).toThrow()
})

test.each([14, 15])('专家名称长度边界 %i 字符通过', (length) => {
  expect(() => validateExpertNameLength('a'.repeat(length))).not.toThrow()
})
test('专家名称长度边界 16 字符拒绝', () => {
  expect(() => validateExpertNameLength('a'.repeat(16))).toThrow(
    '专家名称不能超过 15 个字符',
  )
})
test.each(['中'.repeat(14) + 'a', '中'.repeat(15)])(
  '中英文名称按 Unicode 码点计算 %s',
  (value) => {
    expect(() => validateExpertNameLength(value)).not.toThrow()
  },
)
test.each(['', '   '])('拒绝空名称 %j', (value) => {
  expect(() => validateExpertNameLength(value)).toThrow('专家名称不能为空')
})
