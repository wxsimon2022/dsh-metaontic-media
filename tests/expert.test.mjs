import { test, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import {
  articleIllustrationPrompt,
  articleWritingPrompt,
  copywriterBrand,
  copywriterPrompt,
  imageCreationPrompt,
} from '@metaontic/media-prompts'
import {
  agentFile,
  avatarFile,
  expertFiles,
  pluginFile,
  readConnectorIdentity,
  renderAgent,
  skillSpecs,
} from '../scripts/build/expert.mjs'
import {
  validateExpert,
  validateExpertNameLength,
} from '../scripts/release/validate-expert.mjs'

const source = 'apps/workbuddy/experts/copywriter/'
const read = (path) => readFileSync(source + path, 'utf8')
const { version } = JSON.parse(readFileSync('package.json', 'utf8'))
const plugin = { ...JSON.parse(read(pluginFile)), version }
const agent = renderAgent(read(agentFile), copywriterBrand)
const prompts = {
  copywriterBrand,
  articleWritingPrompt,
  imageCreationPrompt,
  articleIllustrationPrompt,
  copywriterPrompt,
}
const files = {
  [agentFile]: Buffer.from(agent),
  [avatarFile]: readFileSync(source + 'assets/expert.png'),
  [pluginFile]: Buffer.from(JSON.stringify(plugin)),
  'README.md': Buffer.from(read('README.md')),
}
for (const spec of skillSpecs)
  files[`skills/${spec.name}/SKILL.md`] = Buffer.from(
    read(spec.template)
      .replace('{{VERSION}}', version)
      .replace('{{PROMPT}}', () => prompts[spec.prompt]),
  )

function check(changes = {}) {
  const input = { ...files, ...changes }
  validateExpert(
    (path) => input[path] ?? Buffer.from('测试资源'),
    prompts,
    version,
  )
}

test('专家强制绑定 MetaOntic AI Connector，职责提示词精简并关联三个公共技能', () => {
  check()
  expect(agent).not.toContain(copywriterPrompt)
  expect(plugin.dependencies).toEqual({ connectors: ['metaontic-ai'] })
  expect(skillSpecs.map((skill) => skill.name)).toEqual([
    'article-writing',
    'image-creation',
    'article-illustration',
  ])
})
test('统一专家品牌配置供 WorkBuddy 使用，名称按 Unicode 码点符合长度边界', () => {
  expect(copywriterBrand.displayName).toEqual({
    zh: 'MetaOntic自媒体助手',
    en: 'MetaOntic AI',
  })
  expect(Array.from(copywriterBrand.displayName.zh)).toHaveLength(14)
  expect(() =>
    validateExpertNameLength(copywriterBrand.displayName.zh),
  ).not.toThrow()
  expect(copywriterBrand.profession).toEqual({
    zh: 'MetaOntic自媒体助手',
    en: 'AI Media Creator',
  })
  expect(copywriterBrand.slogan).toBe('一个人，也能拥有自己的创作团队。')
})
test('Expert dependency、Connector source 和 MCP Server 标识一致', () => {
  expect(readConnectorIdentity()).toEqual({
    source: 'metaontic-ai',
    mcpServer: 'metaontic-ai',
  })
  expect(() =>
    validateExpert(
      (path) => files[path] ?? Buffer.from('测试资源'),
      prompts,
      version,
      { source: 'metaontic-ai', mcpServer: 'other-server' },
    ),
  ).toThrow('Connector source 与 MCP Server 标识不一致')
})
test('专家按当前工具 Schema 和命名空间发现能力，工具缺失时降级', () => {
  expect(agent).toContain('命名空间前缀')
  expect(agent).toContain('输入/输出 Schema')
  expect(agent).toContain('属于 MetaOntic AI Connector')
  expect(agent).toContain('若未提供该工具')
  expect(agent).toContain('不安装 npm 包')
  expect(agent).toContain('WorkBuddy 连接器中添加 MetaOntic AI')
})
test('Expert 归档清单只包含 Agent、三个 Skill 与静态资源', () => {
  expect(expertFiles).toEqual([
    '.codebuddy-plugin/plugin.json',
    'README.md',
    'agents/copywriter.md',
    'avatars/expert.png',
    'skills/article-illustration/SKILL.md',
    'skills/article-writing/SKILL.md',
    'skills/image-creation/SKILL.md',
  ])
  expect(
    expertFiles.some((path) =>
      /mcp\.mjs|node_modules|image-generate\.mjs/.test(path),
    ),
  ).toBe(false)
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
  [agentFile, agent.replace('"name": "copywriter"', '"name": "other"')],
  [
    agentFile,
    agent.replace('"skills": [', '"tools": [\n    "Read"\n  ],\n  "skills": ['),
  ],
  [agentFile, agent.replace('"article-writing"', '"other"')],
  ['skills/image-creation/SKILL.md', '{{UNKNOWN}}'],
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
