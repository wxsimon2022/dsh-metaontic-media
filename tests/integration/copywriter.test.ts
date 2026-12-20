import { expect, test } from 'vitest'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { version } from '../../package.json'

const { load } = createRequire(import.meta.url)('js-yaml')
const zip = 'releases/workbuddy/metaontic-copywriter-' + version + '.zip'
const tgz = 'releases/dsh/dsh-metaontic-media-' + version + '.tgz'
const run = (command: string, ...args: string[]) =>
  execFileSync(command, args, { encoding: 'utf8' })
const unpack = (name: string) => run('tar', '-xOzf', tgz, 'package/' + name)
const skill = run('unzip', '-p', zip, 'SKILL.md')
const [, header, body] = skill.split(/^---$/m)

test('写作技能只交付根目录 Markdown 与空参考目录', () => {
  expect(run('unzip', '-Z1', zip).trim().split('\n').sort()).toEqual([
    'SKILL.md',
    'references/',
  ])
  expect(skill).toBe(
    readFileSync('dist/workbuddy/skills/copywriter/SKILL.md', 'utf8'),
  )
  expect(load(header)).toMatchObject({
    name: 'metaontic-copywriter',
    version,
    display_name: '软文写作助手',
  })
  expect(skill).not.toMatch(
    /\{\{|\$\{|<%|https?:|API_KEY|\b(?:MCP|node|connector)\b/i,
  )
})
test('DSH 归档在无凭证、工具和网络的模拟宿主注册单个写作预设并释放', () => {
  const pkg = JSON.parse(unpack('package.json'))
  expect(pkg.exports['./copywriter']).toBe('./copywriter.js')
  expect(load(unpack('cordis.patch.yml'))[0].insert).toContainEqual({
    id: 'metaontic-copywriter',
    name: pkg.name + '/copywriter',
  })
  const source = unpack('copywriter.js')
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
        name: '软文写作助手',
        description: expect.stringContaining('品牌宣传'),
        plugins: [
          {
            id: 'persona',
            name: '@deepseek-ai/dsh-persona',
            config: { prefix: body.trim() },
          },
        ],
      },
    ],
  })
})
test('两个归档共用七份完整创作规则', () => {
  for (const part of [
    'system',
    'writing-rules',
    'platforms/wechat',
    'platforms/xiaohongshu',
    'platforms/zhihu',
    'platforms/moments',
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
