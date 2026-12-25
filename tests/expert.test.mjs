import { test, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import * as allPrompts from '@metaontic/media-prompts'
import {
  articleIllustrationPrompt,
  articleWritingPrompt,
  copywriterBrand,
  copywriterPrompt,
  imageCreationPrompt,
  videoCreationPrompt,
} from '@metaontic/media-prompts'
import {
  agentFile,
  inlineExpertMcpConfig,
  expertLayout,
  inlineMcpFile,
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
  videoCreationPrompt,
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
const skill = (name) => files[`skills/${name}/SKILL.md`].toString()

function check(changes = {}) {
  const input = { ...files, ...changes }
  validateExpert(
    (path) => input[path] ?? Buffer.from('测试资源'),
    prompts,
    version,
  )
}

test('专家强制绑定 MetaOntic AI Connector，职责提示词精简并关联四个公共技能', () => {
  check()
  expect(agent).not.toContain(copywriterPrompt)
  expect(plugin.dependencies).toEqual({ connectors: ['metaontic-ai'] })
  expect(skillSpecs.map((skill) => skill.name)).toEqual([
    'article-writing',
    'image-creation',
    'article-illustration',
    'video-creation',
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
    zh: 'AI自媒体创作专家',
    en: 'AI Content Creator',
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
test('仅查询或设置模型也路由图片技能，不依赖实际生图意图', () => {
  expect(agent).toContain(
    '图片模型查询、选择、设置与重置：使用 `image-creation`',
  )
  expect(agent).toContain('即使用户只要求查询或修改模型、不需要创作')
  expect(agent).toContain('连接器只配置 API Key')
  expect(agent).toContain('查询和设置不生图')
  expect(agent).toContain('缺少工具时说明当前连接器未提供，不假装已保存')
  expect(agent).not.toMatch(/Seedream|doubao-seedream-/i)
  expect(copywriterBrand.welcomeMessage).toContain('查看图片模型')
})
test('精确锁定的连接器升级须安装新版，而不是重连旧版', () => {
  expect(agent).toContain('安装或更新到已锁定新版 MCP')
  expect(agent).toContain('仅重连或重启不会改变锁定版本')
  expect(agent).not.toContain(
    '请重新连接 MetaOntic AI 连接器，或重新启动 WorkBuddy 后再次检查运行版本',
  )
})
test('Expert 归档清单只包含 Agent、四个 Skill 与静态资源', () => {
  expect(expertFiles).toEqual([
    '.codebuddy-plugin/plugin.json',
    'README.md',
    'agents/copywriter.md',
    'avatars/expert.png',
    'skills/article-illustration/SKILL.md',
    'skills/article-writing/SKILL.md',
    'skills/image-creation/SKILL.md',
    'skills/video-creation/SKILL.md',
  ])
  expect(
    expertFiles.some((path) =>
      /mcp\.mjs|node_modules|image-generate\.mjs/.test(path),
    ),
  ).toBe(false)
})
test('Expert 支持不递增基础版本的 patchN 版本标签，并拒绝非法补丁号', () => {
  const patch = version + '-patch1'
  const patchFiles = { ...files }
  patchFiles[pluginFile] = Buffer.from(
    JSON.stringify({ ...plugin, version: patch }),
  )
  for (const spec of skillSpecs) {
    const file = `skills/${spec.name}/SKILL.md`
    patchFiles[file] = Buffer.from(
      patchFiles[file]
        .toString()
        .replace(`version: '${version}'`, `version: '${patch}'`),
    )
  }
  const validatePatch = (target) =>
    validateExpert(
      (path) => patchFiles[path] ?? Buffer.from('测试资源'),
      prompts,
      target,
    )
  expect(() => validatePatch(patch)).not.toThrow()
  expect(() => validatePatch(version + '-patch0')).toThrow()
  expect(() => validatePatch(version + '-patch01')).toThrow()
  expect(() => validatePatch(version + 'patch1')).toThrow()
})
test('WorkBuddy 图片交付使用 present_files 和当前工作区文件，不把 image 块当成已显示', () => {
  for (const text of [agent, skill('image-creation')]) {
    for (const term of [
      'present_files',
      'media_deliver',
      'delivery.mode=default_storage',
      'delivery.mode=workspace',
      'MCP 返回的 image 内容块只进入模型上下文',
      '不等于用户界面',
      'outputs/',
      '当前会话工作区',
      '~/.metaontic-media',
      '无法展示预览',
      '停止要求用户确认构图',
      'taskId',
      'UUID',
      '内部存储目录',
    ])
      expect(text).toContain(term)
  }
  expect(agent).toContain('未获明确授权不得提交 final')
  expect(skill('image-creation')).toContain('未获明确授权不得提交 final')
  expect(skill('image-creation')).toContain(
    '重复查询已完成任务时重新交付已有图片',
  )
  expect(agent).not.toContain('提供真实文件名及相对路径')
  expect(agent).not.toContain('只说明真实相对路径及限制')
  for (const text of [
    agent,
    skill('image-creation'),
    skill('article-illustration'),
  ])
    expect(text).not.toMatch(
      /提供真实文件名及相对路径|必须明确提供实际返回的文件名和相对 localPath|展示实际预览图片和文件入口/,
    )
})
test('专家确认流程优先使用宿主交互式选择并保留文字回退', () => {
  expect(agent).toContain('## 交互式确认')
  expect(agent).toContain('AskUserQuestion')
  expect(agent).toContain('不替代宿主对计费或上传工具的审批')
  expect(agent).toContain('回退为同一组文字选项')
  for (const text of [
    agent,
    skill('image-creation'),
    skill('article-illustration'),
    skill('video-creation'),
  ]) {
    expect(text).toContain('交互式')
    expect(text).toContain('工具不可用')
  }
  expect(skill('image-creation')).toContain('宿主实际提供结构化提问工具时')
  expect(skill('image-creation')).toContain('工具不可用时再在回复中展示')
  expect(skill('article-illustration')).toContain(
    '优先通过一次交互式提问完成一次性确认整体配图方案',
  )
  expect(skill('article-illustration')).toContain(
    '宿主实际提供结构化提问工具则优先用交互式选择',
  )
  expect(skill('video-creation')).toContain('优先集中到一次交互式提问')
  expect(skill('video-creation')).toContain(
    '首帧图片及历史任务选择优先用交互式选择',
  )
  expect(agent).toContain('历史作品或目标版本选择')
  expect(agent).toContain('文章插图替换确认')
  expect(agent).toContain('视频首帧选择')
})
test('图片设计师确认流程优先使用宿主交互式选择并保留文字回退', () => {
  const dir = 'apps/workbuddy/experts/image-designer/'
  const designerAgent = renderAgent(
    readFileSync(dir + 'agents/image-designer.md', 'utf8'),
    allPrompts.imageDesignerBrand,
  )
  expect(designerAgent).toContain('## 交互式确认')
  for (const rule of [
    'AskUserQuestion',
    '不替代宿主对付费或上传工具的审批',
    '回退为同一组文字选项',
    '2K 高清授权',
    '目标图片或历史版本选择',
  ])
    expect(designerAgent).toContain(rule)
  const designerSkill = readFileSync(dir + 'skills/image-design.md', 'utf8')
    .replace('{{VERSION}}', version)
    .replace('{{PROMPT}}', () => allPrompts.imageDesignerPrompt)
  for (const rule of [
    '优先用交互式选择',
    '工具不可用时再文字确认',
    '交互选择不替代宿主付费或上传审批',
    '2K 高清授权',
    '目标图片/历史版本选择',
  ])
    expect(designerSkill).toContain(rule)
})
test('WorkBuddy 图文交付使用 present_files 交付工作区 HTML 或图片', () => {
  const text = skill('article-illustration')
  for (const term of [
    'present_files',
    'media_deliver',
    'article-preview.html',
    'standaloneHtmlPath',
    'outputs/',
    '当前会话工作区',
    '~/.metaontic-media',
    'MCP 返回的 image 内容块只进入模型上下文',
    '无法展示预览',
    '停止要求用户确认构图',
    '未获明确授权不得提交 final',
  ])
    expect(text).toContain(term)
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

test('专家介绍、标签、对话入口与新版白底头像使用统一品牌配置', async () => {
  expect(
    Array.from(copywriterBrand.description.zh).length,
  ).toBeGreaterThanOrEqual(40)
  expect(Array.from(copywriterBrand.description.zh).length).toBeLessThanOrEqual(
    50,
  )
  expect(copywriterBrand.description.zh).toContain('视觉设计')
  expect(copywriterBrand.tags.map(({ zh }) => zh)).toEqual([
    '自媒体创作',
    '专业视觉设计',
    '短视频创作',
  ])
  expect(copywriterBrand.quickPrompts.map(({ zh }) => zh)).toEqual([
    expect.stringContaining('完成整篇图文排版'),
    expect.stringContaining('专业视觉设计师'),
    expect.stringContaining('先确认镜头脚本、时长、画幅与清晰度'),
  ])
  expect(plugin.defaultInitPrompt).toEqual(copywriterBrand.quickPrompts[0])
  expect(agent).toContain('今天，你想创作什么？')
  expect(agent).toContain('查看图片模型')
  const { createRequire } = await import('node:module')
  const require = createRequire(
    new URL('../packages/core/package.json', import.meta.url),
  )
  const { decode } = require('fast-png')
  const decoded = decode(files[avatarFile])
  expect([decoded.width, decoded.height]).toEqual([512, 512])
  expect(decoded.channels).toBe(3)
  expect(files[avatarFile].length).toBeLessThanOrEqual(500000)
  for (const [x, y] of [
    [0, 0],
    [511, 0],
    [0, 511],
    [511, 511],
    [256, 0],
    [0, 256],
    [511, 256],
    [256, 511],
  ]) {
    const start = (y * decoded.width + x) * decoded.channels
    expect([...decoded.data.subarray(start, start + 3)]).toEqual([
      255, 255, 255,
    ])
  }
  // 品牌素材和业务测试样本应独立维护。
  expect(
    files[avatarFile].equals(readFileSync('tests/fixtures/sample-image.png')),
  ).toBe(false)
})

test('图片设计师的内置 MCP 资源、独立 npm 版本与安全凭证严格校验', () => {
  const id = 'image-designer'
  const { definition, agentFile, skillSpecs, expertFiles } = expertLayout(id)
  const dir = 'apps/workbuddy/experts/' + id + '/'
  const read = (file) => readFileSync(dir + file)
  const config = inlineExpertMcpConfig(definition)
  const futureExpertVersion = '9.9.99'
  const plugin = {
    ...JSON.parse(read(pluginFile)),
    version: futureExpertVersion,
  }
  const resources = {
    [pluginFile]: Buffer.from(JSON.stringify(plugin)),
    [agentFile]: Buffer.from(
      renderAgent(read(agentFile).toString(), allPrompts.imageDesignerBrand),
    ),
    [avatarFile]: read('assets/expert.png'),
    'README.md': read('README.md'),
    [inlineMcpFile]: Buffer.from(JSON.stringify(config)),
  }
  for (const spec of skillSpecs)
    resources['skills/' + spec.name + '/SKILL.md'] = Buffer.from(
      read(spec.template)
        .toString()
        .replace('{{VERSION}}', futureExpertVersion)
        .replace('{{PROMPT}}', () => allPrompts[spec.prompt]),
    )
  const validate = (changed = {}) => {
    const data = { ...resources, ...changed }
    validateExpert(
      (file) => data[file],
      allPrompts,
      futureExpertVersion,
      undefined,
      id,
    )
  }
  expect(expertFiles).toContain(inlineMcpFile)
  expect(config.mcpServers['metaontic-ai'].args).toEqual([
    '-y',
    'metaontic-media-mcp@' + definition.workbuddyMcpVersion,
  ])
  expect(config.mcpServers['metaontic-ai'].args.join(' ')).not.toContain(
    futureExpertVersion,
  )
  expect(() => validate()).not.toThrow()
  expect(() => validate({ [inlineMcpFile]: undefined })).toThrow()
  for (const args of [
    ['-y', 'metaontic-media-mcp@latest'],
    ['-y', 'metaontic-media-mcp@9.9.99'],
  ]) {
    const changed = structuredClone(config)
    changed.mcpServers['metaontic-ai'].args = args
    expect(() =>
      validate({ [inlineMcpFile]: Buffer.from(JSON.stringify(changed)) }),
    ).toThrow()
  }
  const changed = structuredClone(config)
  changed.mcpServers['metaontic-ai'].env.METAONTIC_API_KEY =
    'unsafe-secret-value'
  expect(() =>
    validate({ [inlineMcpFile]: Buffer.from(JSON.stringify(changed)) }),
  ).toThrow()
  expect(() =>
    validate({
      [pluginFile]: Buffer.from(
        JSON.stringify({
          ...plugin,
          dependencies: {
            ...plugin.dependencies,
            connectors: ['metaontic-ai'],
          },
        }),
      ),
    }),
  ).toThrow()
})

test('图片设计师专属规格确认覆盖创作参数、批量及授权边界，不改变自媒体规则', () => {
  const prompt = allPrompts.imageDesignerPrompt
  const start = prompt.indexOf('## 生图规格确认（图片设计师专用')
  const end = prompt.indexOf('## 设计方法', start)
  expect(start).toBeGreaterThanOrEqual(0)
  expect(end).toBeGreaterThan(start)
  const spec = prompt.slice(start, end)
  for (const field of [
    '**用途与受众**',
    '**画幅比例与尺寸**',
    '**视觉风格**',
    '**图片数量**',
    '**图片模型**',
    '**画面文案与素材**',
    '**交付规格**',
  ])
    expect(spec).toContain(field)
  for (const rule of [
    '关键规格缺失，必须先以用户可见的消息集中询问并等待回复',
    '优先用一次交互式提问收集缺失规格',
    '工具不可用、调用失败或被关闭时',
    '2–4 个可执行候选',
    '2–4 个针对内容的候选',
    '已给比例、宽高或要求沿用底图时不重复询问',
    '推荐，可修改',
    '待选择',
    '默认建议 1 张',
    '每次工具调用 count=1',
    '独立 requestId',
    'media_preferences_get',
    'media_model_list',
    '本次选择不改变长期偏好',
    '无文字需求默认无文字',
    '参考图为可选',
    '1K 原生预览',
    '最长边 768px',
    '选择高清目标只是意向',
    '仅选择规格并不等于付费授权',
    '明确委托执行及可信无扣费沙箱',
    '历史查询、原任务取件或免费文件处理',
    '付费局部改图仅重新确认变化的规格',
    '此时不提交新任务',
    '再独立确认 2K 高清',
  ])
    expect(spec).toContain(rule)
  expect(spec).not.toContain('不假设宿主提供交互表单')
  expect(allPrompts.copywriterPrompt).not.toContain(
    '## 生图规格确认（图片设计师专用',
  )
  expect(allPrompts.imageCreationPrompt).not.toContain(
    '## 生图规格确认（图片设计师专用',
  )
})
