import { expect, test } from 'vitest'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { createHash } from 'node:crypto'
import { version } from '../../package.json'
import {
  getExpertProfile,
  lessonPlannerBrand,
  lessonPlannerPrompt,
  lessonVideoPrompt,
  lessonDesignPrompt,
  lessonSlidesPrompt,
  unitPracticePrompt,
} from '@metaontic/media-prompts'

const { load } = createRequire(import.meta.url)('js-yaml')
const id = 'lesson-planner'
const zip = `releases/${version}/workbuddy/expert/${id}/metaontic-lesson-planner-${version}.zip`
const tgz = `releases/${version}/dsh/dsh-metaontic-media-${version}.tgz`
const run = (command: string, ...args: string[]) =>
  execFileSync(command, args, { encoding: 'utf8' })
const unzip = (name: string) => run('unzip', '-p', zip, name)
const skills = {
  'lesson-video': lessonVideoPrompt,
  'lesson-design': lessonDesignPrompt,
  'lesson-slides': lessonSlidesPrompt,
  'unit-practice': unitPracticePrompt,
}
const source = (name: string) =>
  readFileSync('packages/prompts/teaching/' + name + '.md', 'utf8').trim()

test('备课预设与四个独立技能复用同一份规则，不引入付费媒体流程', () => {
  const profile = getExpertProfile(id)
  expect(profile.definition.capabilities).toEqual(['teaching'])
  expect(profile.definition.connectors).toEqual([])
  expect(profile.definition.requiredTools).toEqual([])
  expect(profile.brand).toEqual(lessonPlannerBrand)
  for (const action of [
    'login_status',
    'login_open',
    'login_wait',
    'login_clear',
    'lesson_select',
  ]) {
    expect(lessonVideoPrompt).toContain('education_' + action)
  }
  const common = source('system')
  const check = readFileSync('packages/prompts/src/delivery.md', 'utf8').trim()
  for (const rule of [
    '必须调用 `AskUserQuestion` 并等待真实回答',
    '`ask_user_question`',
    '按实际命名空间和 Schema',
    '跨技能沿用同一份答案',
    '工具不可用、调用失败或弹窗关闭时',
    '不自动采用推荐',
  ])
    expect(common).toContain(rule)
  expect(profile.prompt).toBe(
    [common, ...Object.keys(skills).map(source), check].join('\n\n'),
  )
  expect(profile.prompt).not.toMatch(
    /metaontic-ai|image_task_submit|video_task_submit|aff=/,
  )
  for (const [name, prompt] of Object.entries(skills)) {
    expect(prompt).toBe([common, source(name), check].join('\n\n'))
  }
})

test('WorkBuddy 备课助手独立归档不带连接器，四个技能均可单独加载', () => {
  expect(run('unzip', '-Z1', zip).trim().split('\n').sort()).toEqual(
    [
      '.codebuddy-plugin/plugin.json',
      'README.md',
      'agents/lesson-planner.md',
      'avatars/expert.png',
      ...Object.keys(skills).map((name) => 'skills/' + name + '/SKILL.md'),
    ].sort(),
  )
  const plugin = JSON.parse(unzip('.codebuddy-plugin/plugin.json'))
  expect(plugin).not.toHaveProperty('dependencies')
  expect(plugin).toMatchObject({
    name: 'metaontic-lesson-planner',
    agentName: id,
    categoryId: '15-Education',
    version,
    agents: ['./agents/lesson-planner.md'],
    displayName: lessonPlannerBrand.displayName,
    quickPrompts: lessonPlannerBrand.quickPrompts,
    skills: Object.keys(skills).map((name) => './skills/' + name),
  })
  const agent = unzip('agents/lesson-planner.md')
  expect(agent).toContain(lessonPlannerBrand.roleIdentity)
  expect(agent).toContain('必须调用 `AskUserQuestion`')
  expect(agent).toContain('`ask_user_question`')
  expect(load(agent.split('---\n')[1]).skills).toEqual(Object.keys(skills))
  for (const [name, prompt] of Object.entries(skills)) {
    expect(unzip('skills/' + name + '/SKILL.md')).toContain(prompt)
  }
})

test('DSH 归档能独立加载和卸载备课助手，只注入一次备课原则', () => {
  const unpack = (file: string) => run('tar', '-xOzf', tgz, 'package/' + file)
  expect(JSON.parse(unpack('package.json')).exports['./lesson-planner']).toBe(
    './lesson-planner.js',
  )
  expect(unpack('cordis.patch.yml')).toContain(
    'dsh-metaontic-media/lesson-planner',
  )
  const standalone = unpack('lesson-planner.js')
  expect(standalone).not.toMatch(
    /MetaOntic图片设计师|MetaOntic自媒体助手|image_task_submit|video_task_submit/,
  )
  for (const file of ['copywriter.js', 'image-designer.js'])
    expect(unpack(file)).not.toContain(lessonPlannerBrand.roleIdentity)
  const result = execFileSync(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      `
    import {readFileSync} from 'node:fs'
    globalThis.fetch = () => { throw Error('禁止联网') }
    const {inject,apply} = await import('data:text/javascript;base64,' + readFileSync(0).toString('base64'))
    const rows = []
    let dispose,removed = false
    await apply({agentPresets:{async register(row){rows.push(row);return async()=>{removed=true}}},effect(fn){dispose=fn()}})
    await dispose()
    console.log(JSON.stringify({inject,rows,removed}))
  `,
    ],
    { encoding: 'utf8', input: standalone },
  )
  const brand = lessonPlannerBrand
  expect(JSON.parse(result)).toEqual({
    inject: ['agentPresets'],
    removed: true,
    rows: [
      {
        id,
        name: brand.displayName.zh,
        description: brand.description.zh,
        plugins: [
          {
            id: 'persona',
            name: '@deepseek-ai/dsh-persona',
            config: {
              prefix: [
                brand.roleIdentity,
                brand.welcomeGuidance,
                brand.welcomeMessage,
                lessonPlannerPrompt,
              ].join('\n\n'),
            },
          },
        ],
      },
    ],
  })
})

test.each([true, false])(
  '备课助手从 ZIP 实际预检，不把无依赖当作宿主验收通过 (local=%s)',
  (local) => {
    const report = JSON.parse(
      run(
        process.execPath,
        'scripts/release/expert-preflight.mjs',
        '--id=' + id,
        ...(local ? ['--local'] : []),
      ),
    )
    expect(report).toMatchObject({
      expertId: id,
      expertSha512: createHash('sha512')
        .update(readFileSync(zip))
        .digest('hex'),
      mode: local ? 'local-candidate' : 'published',
      dependencyKind: 'host-only',
      status: 'passed',
      publishedDependencyVerified: false,
      hostStatus: 'not-tested',
      reviewReady: false,
      checks: [
        { id: 'expert-archive', status: 'passed' },
        { id: 'dependency', status: 'passed' },
      ],
    })
    expect(report).not.toHaveProperty('declaredMcpVersion')
  },
)
