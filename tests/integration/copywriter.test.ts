import { expect, test } from 'vitest'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { version } from '../../package.json'
import { copywriterBrand } from '../../packages/prompts/src/copywriter-brand'
import { copywriterPrompt } from '@metaontic/media-prompts'

const { load } = createRequire(import.meta.url)('js-yaml')
const zip =
  'releases/' +
  version +
  '/workbuddy/expert/copywriter/metaontic-creator-' +
  version +
  '.zip'
const tgz =
  'releases/' + version + '/dsh/dsh-metaontic-media-' + version + '.tgz'
const run = (command: string, ...args: string[]) =>
  execFileSync(command, args, { encoding: 'utf8' })
const unpack = (name: string) => run('tar', '-xOzf', tgz, 'package/' + name)
const body = copywriterPrompt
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
    '../image/parameters',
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
      '整篇图文预览与确认',
      '所有获准预览到终态后',
      '先按每个 slot 的来源核实实际可选高清能力',
      '再单独询问是否将具备相应能力的全部或指定图片升级高清',
      '宿主备用插槽绝不调用 MetaOntic stage=final',
      'standaloneHtmlPath',
      '失败保留对应已确认预览',
      '缺少图片生成工具时的备用路径',
      '宿主真实提供且 Schema 可核实的图片生成工具',
      '保持已确认的固定 slot 编号、位置和阅读顺序',
      '使用宿主实际提供的文件生成能力完成可访问的图文文件',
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

test('公共图片与图文规则要求真实交付，不能把图片块或路径当成展示', () => {
  for (const term of [
    'MCP 返回的 image 内容块只供模型读取',
    '不等于用户界面已经显示',
    '不得只返回文件名、相对路径、尺寸、内容描述或 JSON',
    '不得在用户无法查看时继续要求确认构图',
    '重复查询已完成任务时，应重新交付已有预览图片',
    '通过当前宿主真实支持的图片/文件交付方式',
  ])
    expect(body).toContain(term)
})

test('专家归档仅含一个 Agent 和四个独立职责技能，不包含 Skill CLI', () => {
  const expert = zip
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
      './skills/video-creation',
    ],
  })
  expect(manifest.dependencies).toEqual({ connectors: ['metaontic-ai'] })
  expect(manifest.displayName).toEqual(copywriterBrand.displayName)
  expect(manifest.profession).toEqual(copywriterBrand.profession)
  expect(manifest.tags).toEqual(copywriterBrand.tags)
  expect(manifest.quickPrompts).toEqual(copywriterBrand.quickPrompts)
  expect(manifest.displayDescription).toEqual(copywriterBrand.description)
  expect(manifest.defaultInitPrompt).toEqual(copywriterBrand.quickPrompts[0])
  expect(execFileSync('unzip', ['-p', expert, 'avatars/expert.png'])).toEqual(
    readFileSync('apps/workbuddy/experts/copywriter/assets/expert.png'),
  )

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
    'skills/video-creation/SKILL.md',
  ])
  expect(
    entries.some((entry) =>
      /mcp\.mjs|node_modules|image-generate\.mjs/.test(entry),
    ),
  ).toBe(false)
  const agent = run('unzip', '-p', expert, 'agents/copywriter.md')
  expect(agent).toContain('手机连接电脑')
  expect(agent).toContain('编号短选项')
  expect(agent).toContain('高清不得套用预览编号')
  expect(agent).toContain('仅免费重交付缺失项一次')
  expect(agent).not.toContain('m.hadloop.com')
  expect(load(agent.split(/^---$/m)[1])).toMatchObject({
    name: 'copywriter',
    displayName: copywriterBrand.displayName,
    profession: copywriterBrand.profession,
    skills: [
      'article-writing',
      'image-creation',
      'article-illustration',
      'video-creation',
    ],
  })
  expect(agent).not.toContain(body.trim())
  for (const tool of [
    'image_edit',
    'image_inspect',
    'image_task_submit',
    'image_task_get',
    'media_model_list',
    'media_preferences_get',
    'media_preferences_set',
  ]) {
    expect(agent).toContain(tool)
    expect(body).toContain(tool)
    expect(
      run('unzip', '-p', expert, 'skills/image-creation/SKILL.md'),
    ).toContain(tool)
  }
  for (const rule of ['requestId', 'retryable=false', 'artifact_unavailable']) {
    expect(agent).toContain(rule)
    expect(body).toContain(rule)
    expect(
      run('unzip', '-p', expert, 'skills/image-creation/SKILL.md'),
    ).toContain(rule)
  }
  expect(agent).toContain('命名空间前缀')
  expect(agent).toContain('不安装 npm 包')
  expect(agent).toContain('present_files')
  expect(agent).toContain('MCP 返回的 image 内容块只进入模型上下文')
  expect(agent).toContain('当前会话工作区')
  expect(agent).toContain('outputs/')
  const imageSkill = run(
    'unzip',
    '-p',
    expert,
    'skills/image-creation/SKILL.md',
  )
  expect(imageSkill).toContain('present_files')
  expect(imageSkill).toContain('MCP 返回的 image 内容块只进入模型上下文')
  expect(imageSkill).toContain('当前会话工作区')
  expect(imageSkill).toContain('outputs/')
  expect(imageSkill).toContain('使用宿主备用图片时')
  expect(agent).toContain('缺少图片生成工具时的备用路径')
  expect(agent).toContain('使用宿主备用图片或没有 article_compose 时')
  const illustrationSkill = run(
    'unzip',
    '-p',
    expert,
    'skills/article-illustration/SKILL.md',
  )
  expect(illustrationSkill).toContain('present_files')
  expect(illustrationSkill).toContain('article-preview.html')
  expect(illustrationSkill).toContain('standaloneHtmlPath')
  expect(illustrationSkill).toContain('使用宿主备用图片时')
  expect(illustrationSkill).toContain('保持固定 slot 编号和阅读顺序')
  for (const skill of [
    'article-writing',
    'image-creation',
    'article-illustration',
  ]) {
    const content = run('unzip', '-p', expert, `skills/${skill}/SKILL.md`)
    expect(content).toContain('name: ' + skill)
    expect(content).toContain('MetaOntic')
    if (skill !== 'article-writing')
      expect(content).toContain(
        readFileSync('packages/prompts/image/parameters.md', 'utf8').trim(),
      )
    expect(content).not.toMatch(/npx|image-generate\.mjs|fetch\(/i)
  }
})

test('实装归档保留专业设计方案确认及预览授权，不静默默认画幅风格', () => {
  const policy = readFileSync(
    'packages/prompts/image/parameters.md',
    'utf8',
  ).trim()
  // DSH 的实际注册前缀已由前面的隔离宿主测试核对等于 body。
  for (const name of ['image-creation', 'article-illustration']) {
    const skill = run('unzip', '-p', zip, 'skills/' + name + '/SKILL.md')
    expect(skill).toContain(policy)
    expect(skill).toContain('禁止在方案确认前调用付费生图')
    expect(skill).toContain('一次性确认批量预览方案及费用')
  }
  const agent = run('unzip', '-p', zip, 'agents/copywriter.md')
  expect(agent).toContain('缺少画幅比例或视觉风格时必须主动确认')
  expect(agent).toContain('方案确认及预览授权前禁止发起付费生图或改图')
  expect(agent).toContain('整体方案未确认前不生图')
  expect(body).toContain(policy)
  expect(body).not.toContain('未指定比例时让工具取场景默认值')
  expect(
    run('unzip', '-p', zip, 'skills/article-writing/SKILL.md'),
  ).not.toContain('## 专业视觉设计工作流')
})

test('实装归档优先使用宿主交互式选择并保留文字回退', () => {
  for (const name of ['image-creation', 'article-illustration']) {
    const skill = run('unzip', '-p', zip, 'skills/' + name + '/SKILL.md')
    for (const rule of [
      '交互式选择（宿主提供提问工具时优先）',
      '`AskUserQuestion`',
      '`ask_user_question`',
      '工具不可用、调用失败或被关闭时，回退为同一组文字选项',
      '不替代宿主对付费或上传工具的审批',
    ])
      expect(skill).toContain(rule)
  }
  const videoSkill = run('unzip', '-p', zip, 'skills/video-creation/SKILL.md')
  expect(videoSkill).toContain('宿主实际提供结构化提问工具时')
  expect(videoSkill).toContain('回退为文字选项并等待回复')
  expect(videoSkill).toContain('交互选择不替代宿主付费审批')
  const agent = run('unzip', '-p', zip, 'agents/copywriter.md')
  expect(agent).toContain('## 交互式确认')
  expect(agent).toContain('AskUserQuestion')
  expect(agent).toContain('工具不可用、调用失败或被关闭时')
})

test('自媒体专家归档新增短视频技能、保留图文技能及视频授权和交付流程', () => {
  const skill = run('unzip', '-p', zip, 'skills/video-creation/SKILL.md')
  const rule = readFileSync('packages/prompts/video/creation.md', 'utf8').trim()
  expect(body).toContain(rule)
  expect(skill).toContain(rule)
  for (const term of [
    '条件齐备立即接续提交',
    '展示后同轮执行',
    '不等用户催问',
    'confirmed=true',
    'video_task_submit',
    'video_task_get',
    'video_deliver',
    'present_files',
    'requestId',
    '不得把内部路径当播放地址',
  ])
    expect(skill).toContain(term)
  expect(run('unzip', '-p', zip, 'agents/copywriter.md')).toContain(
    'video-creation',
  )
})

test('老专家连接器 skipped 时按授权走宿主备用路径并组装图文', () => {
  const agent = run('unzip', '-p', zip, 'agents/copywriter.md')
  expect(agent).not.toContain(
    '只使用当前会话实际暴露且属于 MetaOntic AI Connector 的工具',
  )
  expect(agent).not.toContain('也不得自动改用其他模型或图片服务')
  for (const rule of [
    'MetaOntic AI 是默认且优先的媒体生成服务',
    '没有已提交或状态不明的付费任务',
    '缺少图片生成工具时的备用路径',
    '使用宿主备用图片或没有 article_compose 时',
    '使用宿主备用图片或没有 media_deliver 时',
    '不得冒充 MetaOntic 的 taskId、assetId、versionId、模型偏好、历史或原生分辨率',
  ])
    expect(agent).toContain(rule)

  for (const rule of [
    '## 缺少图片生成工具时的备用路径',
    '用户明确允许改用具体的其他宿主图片生成服务',
    '仅说“沙箱无需人工确认”“尽快出图”不等于允许切换服务',
    '备用结果须通过该宿主实际支持的图片附件或文件交付',
    '它不是 MetaOntic stage=preview',
    '不能拿备用结果直接提交 MetaOntic stage=final',
    '文章配图使用备用图片时，保持已确认的固定 slot 编号、位置和阅读顺序',
    '使用宿主真实提供的文件生成与展示能力完成可访问的 Markdown 或离线 HTML 图文文件',
  ])
    expect(body).toContain(rule)
  for (const name of ['image-creation', 'article-illustration']) {
    const skill = run('unzip', '-p', zip, `skills/${name}/SKILL.md`)
    expect(skill).toContain('## 缺少图片生成工具时的备用路径')
    expect(skill).toContain('使用宿主备用图片时')
  }
})

test('实际自媒体专家 ZIP 与独立 Connector 候选验证 MCP 配置、契约和无凭证状态', () => {
  const result = execFileSync(
    process.execPath,
    ['scripts/release/expert-preflight.mjs', '--id=copywriter', '--local'],
    { encoding: 'utf8', timeout: 90000 },
  )
  expect(JSON.parse(result)).toMatchObject({
    expertId: 'copywriter',
    mode: 'local-candidate',
    dependencyKind: 'market',
    status: 'passed',
    connectorVersion: version,
    declaredMcpVersion: version,
    testedMcpVersion: version,
    publishedDependencyVerified: false,
    hostStatus: 'not-tested',
    reviewReady: false,
  })
}, 95000)
