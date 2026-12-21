import { expect, test } from 'vitest'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { version } from '../../package.json'
import { copywriterBrand } from '../../packages/prompts/src/copywriter-brand'

const { load } = createRequire(import.meta.url)('js-yaml')
const zip = 'releases/workbuddy/metaontic-media-skill-' + version + '.zip'
const tgz = 'releases/dsh/dsh-metaontic-media-' + version + '.tgz'
const run = (command: string, ...args: string[]) =>
  execFileSync(command, args, { encoding: 'utf8' })
const unpack = (name: string) => run('tar', '-xOzf', tgz, 'package/' + name)
const skill = run('unzip', '-p', zip, 'SKILL.md')
const [, header, fullBody] = skill.split(/^---$/m)

const instructions = readFileSync(
  'apps/workbuddy/skills/image-cli.md',
  'utf8',
).trim()
const body = fullBody.slice(
  fullBody.indexOf('## 软文写作'),
  fullBody.indexOf('## 本机健康检查'),
)
test('写作技能含可选生图脚本，公共正文保持独立', () => {
  expect(run('unzip', '-Z1', zip).trim().split('\n').sort()).toEqual([
    'SKILL.md',
    'assets/icon.svg',
    'references/status.md',
    'scripts/image-generate.mjs',
    'scripts/index.mjs',
  ])
  expect(skill).toBe(readFileSync('dist/workbuddy/skill/SKILL.md', 'utf8'))
  expect(load(header)).toMatchObject({
    name: 'metaontic-media',
    version,
    display_name: 'MetaOntic媒体创作助手',
  })
  expect(fullBody.endsWith(instructions + '\n')).toBe(true)
  expect(skill).not.toMatch(/\{\{|\$\{|<%/)
  expect(body).not.toMatch(
    /\{\{|\$\{|<%|https?:|API_KEY|\b(?:MCP|node|connector)\b/i,
  )
})
test('DSH 归档在无凭证、工具和网络的模拟宿主注册单个写作预设并释放', () => {
  const pkg = JSON.parse(unpack('package.json'))
  expect(pkg.exports['./copywriter']).toBe('./copywriter.js')
  expect(load(unpack('cordis.patch.yml'))[0].insert).toContainEqual({
    id: 'metaontic-creator',
    name: pkg.name + '/copywriter',
  })
  const source = unpack('copywriter.js')
  expect(source).toContain('MetaOntic自媒体助手')
  expect(source.split('\n').length).toBeGreaterThan(5)
  expect(source).not.toMatch(
    /\{\{|\$\{|<%|fetch\(|METAONTIC_API_KEY|node:|https?:/,
  )
  const result = execFileSync(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      `
 globalThis.fetch=()=>{throw Error('禁止联网')}
 const {inject,apply}=await import('data:text/javascript;base64,'+process.argv[1])
 const rows=[]
 let dispose,removed=false
 await apply({agentPresets:{async register(row){rows.push(row);return async()=>{removed=true}}},effect(fn){dispose=fn()}})
 await dispose()
 console.log(JSON.stringify({inject,rows,removed}))
 `,
      Buffer.from(source).toString('base64'),
    ],
    { encoding: 'utf8', env: {} },
  )
  expect(JSON.parse(result)).toEqual({
    inject: ['agentPresets'],
    removed: true,
    rows: [
      {
        id: 'copywriter',
        name: copywriterBrand.displayName.zh,
        description: copywriterBrand.description.zh,
        plugins: [
          {
            id: 'persona',
            name: '@deepseek-ai/dsh-persona',
            config: {
              prefix: [
                copywriterBrand.roleIdentity,
                copywriterBrand.welcomeGuidance,
                copywriterBrand.welcomeMessage,
                body.trim(),
              ].join('\n\n'),
            },
          },
        ],
      },
    ],
  })
})
test('两个归档共用完整写作与配图规则', () => {
  for (const part of [
    'system',
    'writing-rules',
    'platforms/wechat',
    'platforms/xiaohongshu',
    'platforms/zhihu',
    'platforms/moments',
    'illustration',
    'layout',
    '../image/prompt-rules',
    '../image/visual-consistency',
    'quality-check',
  ]) {
    const rule = readFileSync(
      'packages/prompts/copywriter/' + part + '.md',
      'utf8',
    ).trim()
    expect(rule).toBeTruthy()
    expect(body).toContain(rule)
  }
})

const scenarios: [string, string[]][] = [
  [
    '写一篇民勤蜜瓜的公众号宣传文章。',
    [
      '微信公众号',
      '未要求配图时直接交付完整文章',
      '不调用生图工具',
      '禁止虚构产品功能',
    ],
  ],
  [
    '写一篇1500字的文章并设计3张配图。',
    [
      '按总数3张处理',
      '配图方案和图片提示词不计入篇幅',
      '封面计入总数',
      '不按固定字数插图',
      '不实际生图',
    ],
  ],
  [
    '给这篇文章生成封面图提示词。',
    ['仅交付封面提示词', '不重写正文', '构图与留白', '图片比例'],
  ],
  [
    '根据文章内容自动配图。',
    [
      '检查本轮实际暴露的工具及授权',
      'image_generate',
      '实际图片尚未生成',
      '保留完整文章和成功图片',
      'Markdown 图片语法',
    ],
  ],
  ['重新设计第二张图片。', ['只改图 2', '保留正文和其他图片', '失败保留原图']],
  [
    '保留正文，仅修改图片风格。',
    ['锁定正文、主体、数量和插入位置', '不擅自重生成'],
  ],
  [
    '去掉所有图片，仅保留文字。',
    ['删除所有图片', '原样保留正文文字', '不追加提问'],
  ],
]
test.each(scenarios)('配图场景提示词覆盖 %s', (input, requirements) => {
  for (const rule of requirements) expect(body, input).toContain(rule)
})
test('图像规则涵盖要素、跨图连续性、无工具回退和可用地址', () => {
  for (const term of [
    '主体',
    '场景',
    '环境',
    '动作或状态',
    '构图',
    '景别',
    '拍摄角度',
    '光线',
    '色彩',
    '视觉风格',
    '图片比例',
    '画面限制',
    '无关文字、水印及虚构 Logo',
    '外貌',
    '包装',
    '布局',
    '读者可访问的图片引用',
    '不猜测地址',
    '无需密钥',
    '提示词不混入正文',
  ])
    expect(body).toContain(term)
  expect(body).not.toContain('不调用工具或外部服务')
})

test('专家归档仅含一个 Agent 和三个独立职责技能，不包含 Skill CLI', () => {
  const expert =
    'releases/workbuddy/experts/metaontic-media-' + version + '.zip'
  const entries = run('unzip', '-Z1', expert).trim().split('\n')
  const manifest = JSON.parse(
    run('unzip', '-p', expert, '.codebuddy-plugin/plugin.json'),
  )
  expect(manifest).toMatchObject({
    name: 'metaontic-creator',
    version,
    agentName: 'copywriter',
    expertType: 'agent',
    skills: [
      './skills/article-writing',
      './skills/image-creation',
      './skills/article-illustration',
    ],
  })
  expect(manifest.dependencies).toEqual({ connectors: ['metaontic-ai'] })
  expect(manifest.displayName).toEqual(copywriterBrand.displayName)
  expect(manifest.profession).toEqual(copywriterBrand.profession)
  expect(manifest.tags).toEqual(copywriterBrand.tags)
  expect(manifest.quickPrompts).toEqual(copywriterBrand.quickPrompts)
  expect(entries.filter((p) => p.startsWith('agents/'))).toEqual([
    'agents/copywriter.md',
  ])
  expect(entries).not.toContain('.mcp.json')
  expect(entries).toEqual([
    '.codebuddy-plugin/plugin.json',
    'README.md',
    'agents/copywriter.md',
    'avatars/expert.png',
    'skills/article-illustration/SKILL.md',
    'skills/article-writing/SKILL.md',
    'skills/image-creation/SKILL.md',
  ])
  expect(
    entries.some((entry) =>
      /mcp\.mjs|node_modules|image-generate\.mjs/.test(entry),
    ),
  ).toBe(false)
  const agent = run('unzip', '-p', expert, 'agents/copywriter.md')
  expect(load(agent.split(/^---$/m)[1])).toMatchObject({
    name: 'copywriter',
    displayName: copywriterBrand.displayName,
    profession: copywriterBrand.profession,
    skills: ['article-writing', 'image-creation', 'article-illustration'],
  })
  expect(agent).not.toContain(body.trim())
  expect(agent).toContain('命名空间前缀')
  expect(agent).toContain('不安装 npm 包')
  for (const skill of [
    'article-writing',
    'image-creation',
    'article-illustration',
  ]) {
    const content = run('unzip', '-p', expert, `skills/${skill}/SKILL.md`)
    expect(content).toContain('name: ' + skill)
    expect(content).toContain('MetaOntic')
    expect(content).not.toMatch(/npx|image-generate\.mjs|fetch\(/i)
  }
})
