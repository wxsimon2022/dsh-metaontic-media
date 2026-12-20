import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { copywriterPrompt } from '../../packages/prompts/dist/index.js'
import { metadata } from './manifest.mjs'
import { validateSkill as validateMarkdown } from './skill.mjs'

const root = resolve(import.meta.dirname, '../..')
export const skillDist = resolve(root, 'dist/workbuddy/skills/copywriter')
export const resources = {}
export const skillFiles = ['SKILL.md', 'references/']
export function validateSkill(text) {
  return validateMarkdown(text, 'metaontic-copywriter')
}
export function renderSkill() {
  const text = readFileSync(
    resolve(root, 'apps/workbuddy/skills/copywriter/SKILL.md'),
    'utf8',
  )
    .replace('{{VERSION}}', metadata('workbuddy').version)
    .replace('{{COPYWRITER}}', () => copywriterPrompt)
  validateSkill(text)
  return text
}
export function buildCopywriter() {
  const text = renderSkill()
  rmSync(skillDist, { recursive: true, force: true })
  mkdirSync(resolve(skillDist, 'references'), { recursive: true })
  writeFileSync(resolve(skillDist, 'SKILL.md'), text)
}
