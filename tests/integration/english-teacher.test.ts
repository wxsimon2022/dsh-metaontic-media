import { execFileSync } from 'node:child_process'
import { expect, test } from 'vitest'
import { version } from '../../package.json'
import { getExpertProfile, englishBrand } from '@metaontic/media-prompts'

const id = 'metaontic-english'
const names = ['homework', 'plan', 'script', 'slides', 'unit', 'video'].map(
  (task) => 'metaontic-' + task,
)
const read = (cmd: string, ...args: string[]) =>
  execFileSync(cmd, args, { encoding: 'utf8' })

test('英语专家可单独安装，保留原始标识和六项技能，不混入通用助手身份', () => {
  const zip =
    'releases/' +
    version +
    '/workbuddy/expert/' +
    id +
    '/' +
    id +
    '-' +
    version +
    '.zip'
  const file = (name: string) => read('unzip', '-p', zip, name)
  const plugin = JSON.parse(file('.codebuddy-plugin/plugin.json'))
  expect(plugin).toMatchObject({
    name: id,
    agentName: id,
    displayName: { zh: 'MetaOntic英语老师', en: 'MetaOntic ELT' },
    profession: { zh: 'MetaOntic小学英语教师', en: 'Primary English Teacher' },
    skills: names.map((name) => './skills/' + name),
  })
  expect(plugin.dependencies).toEqual({ connectors: ['metaontic-education'] })
  const agent = file('agents/' + id + '.md')
  expect(agent).toContain('MetaOntic英语老师')
  expect(agent).toContain(plugin.profession.zh)
  expect(englishBrand.profession).toEqual(plugin.profession)
  expect(agent).toContain(englishBrand.roleIdentity)
  for (const name of names) {
    expect(agent).toContain(name)
    const skill = file('skills/' + name + '/SKILL.md')
    expect(skill).toContain('AskUserQuestion')
    expect(skill).not.toMatch(/metaontic_generate|登录|API Key|授权表单/i)
    expect(skill).toContain('education_document_export')
    expect(skill).not.toContain('你是 MetaOntic备课助手')
  }
  expect(file('skills/metaontic-video/SKILL.md')).toContain(
    'education_login_status',
  )
})

test('DSH 英语预设单独导出，不改写通用备课预设', () => {
  const tgz =
    'releases/' + version + '/dsh/dsh-metaontic-media-' + version + '.tgz'
  const file = (name: string) => read('tar', '-xOzf', tgz, 'package/' + name)
  expect(JSON.parse(file('package.json')).exports['./' + id]).toBe(
    './' + id + '.js',
  )
  expect(file('cordis.patch.yml')).toContain('dsh-metaontic-media/' + id)
  expect(getExpertProfile(id).brand.displayName.zh).toBe('MetaOntic英语老师')
  expect(file(id + '.js')).toContain('metaontic_generate')
  expect(file('lesson-planner.js')).not.toContain('metaontic_generate')
  expect(getExpertProfile(id).definition.skills.map((s) => s.name)).toEqual(
    names,
  )
})
