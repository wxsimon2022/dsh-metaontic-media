import assert from 'node:assert/strict'
import {
  copyFileSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { metadata } from './manifest.mjs'
import { buildSkill, skillFiles } from './skill.mjs'

const root = resolve(import.meta.dirname, '../..')
const source = join(root, 'apps/workbuddy/experts/copywriter')
export const expertDist = join(root, 'dist/workbuddy/experts/copywriter')
export const pluginFile = '.codebuddy-plugin/plugin.json'
export const agentFile = 'agents/copywriter.md'
export const skillDir = 'skills/metaontic-media'
export const avatarFile = 'avatars/expert.png'
export const expertFiles = [
  pluginFile,
  agentFile,
  'README.md',
  avatarFile,
  ...skillFiles.map((f) => skillDir + '/' + f),
].sort()

export async function buildExpert(output = expertDist) {
  const { copywriterPrompt } =
    await import('../../packages/prompts/dist/index.js')
  const plugin = JSON.parse(readFileSync(join(source, pluginFile), 'utf8'))
  plugin.version = metadata('workbuddy').version
  const agent = readFileSync(join(source, agentFile), 'utf8')
  assert(
    copywriterPrompt && agent.split('{{COPYWRITER}}').length === 2,
    '公共写作插槽缺失或重复',
  )
  rmSync(output, { recursive: true, force: true })
  for (const path of [pluginFile, agentFile, avatarFile])
    mkdirSync(dirname(join(output, path)), { recursive: true })
  writeFileSync(
    join(output, pluginFile),
    JSON.stringify(plugin, null, 2) + '\n',
  )
  writeFileSync(
    join(output, agentFile),
    agent.replace('{{COPYWRITER}}', () => copywriterPrompt),
  )
  copyFileSync(join(source, 'assets/expert.png'), join(output, avatarFile))
  copyFileSync(join(source, 'README.md'), join(output, 'README.md'))
  await buildSkill(join(output, skillDir))
}
