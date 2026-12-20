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
import { validateExpert } from '../scripts/release/validate-expert.mjs'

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
  { dependencies: { connectors: ['anything'] } },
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

test.each(['zh', 'en'])('拒绝超出 15 字符的专家名称 %s', (lang) => {
  const displayName = { ...plugin.displayName, [lang]: 'a'.repeat(16) }
  expect(() =>
    check({
      [pluginFile]: Buffer.from(JSON.stringify({ ...plugin, displayName })),
    }),
  ).toThrow('专家名称不能超过 15 个字符')
})
