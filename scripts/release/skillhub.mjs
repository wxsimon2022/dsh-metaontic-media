import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { dump, load } from 'js-yaml'
import { skillDist, skillFiles, validateSkill } from '../build/skill.mjs'

// SkillHub 使用独立的 slug/displayName frontmatter；正文和脚本仍复用已验证构建结果。
const text = readFileSync(join(skillDist, 'SKILL.md'), 'utf8')
const { name, description, ...metadata } = validateSkill(text)
const body = text.slice(text.indexOf('\n---\n') + 5)
const slug = name
const displayName = `${metadata.display_name} / ${metadata.display_name_en}`
const summary = `${metadata.description_zh} ${metadata.description_en}`
const skillhubMetadata = { slug, displayName, version: metadata.version, summary }
const doc =
  '---\n' +
  dump(skillhubMetadata, { lineWidth: -1 }) +
  '---\n' +
  body
const temp = mkdtempSync(join(tmpdir(), 'media-skillhub-'))
try {
  for (const file of skillFiles) {
    const dest = join(temp, file)
    mkdirSync(join(dest, '..'), { recursive: true })
    if (file === 'SKILL.md') writeFileSync(dest, doc)
    else copyFileSync(join(skillDist, file), dest)
  }
  const filename = name + '-' + metadata.version + '.zip'
  const archive = join(temp, filename)
  execFileSync('zip', ['-Xq', filename, ...skillFiles], { cwd: temp })
  assert.deepEqual(
    execFileSync('unzip', ['-Z1', archive], { encoding: 'utf8' })
      .trim()
      .split('\n')
      .sort(),
    skillFiles,
  )
  for (const file of skillFiles)
    assert.deepEqual(
      execFileSync('unzip', ['-p', archive, file]),
      readFileSync(join(temp, file)),
    )
  assert.deepEqual(load(doc.split(/^---$/m)[1]), skillhubMetadata)
  mkdirSync('releases/skillhub', { recursive: true })
  for (const entry of readdirSync('releases/skillhub', { withFileTypes: true }))
    if (entry.isFile() && /^metaontic-media-.*\.zip$/.test(entry.name))
      rmSync(join('releases/skillhub', entry.name))
  copyFileSync(archive, join('releases/skillhub', filename))
  console.log(filename)
} finally {
  rmSync(temp, { recursive: true, force: true })
}
