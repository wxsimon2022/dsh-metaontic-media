import { metadata } from './manifest.mjs'
import { build } from 'esbuild'
import {
  copyFileSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { resolve, dirname } from 'node:path'
import { load, JSON_SCHEMA } from 'js-yaml'
import assert from 'node:assert/strict'

const root = resolve(import.meta.dirname, '../..')
const app = resolve(root, 'apps/workbuddy')
export const skillDist = resolve(root, 'dist/workbuddy/skill')
export const resources = {
  'references/status.md': 'skill/references/status.md',
  'assets/icon.svg': 'assets/icon.svg',
}
export const skillFiles = [
  'SKILL.md',
  'scripts/index.mjs',
  ...Object.keys(resources),
].sort()
export function validateSkill(text, name = 'metaontic-media') {
  const match = /^---\r?\n([\s\S]+?)\r?\n---\r?\n([\s\S]*)$/.exec(text)
  assert(match, 'SKILL.md 须以 YAML 头开始，禁止 BOM')
  const meta = load(match[1], { schema: JSON_SCHEMA })
  assert.deepEqual(Object.keys(meta ?? {}).sort(), [
    'description',
    'description_en',
    'description_zh',
    'display_name',
    'display_name_en',
    'name',
    'version',
  ])
  assert.equal(meta.version, metadata('workbuddy').version)
  for (const field of ['display_name', 'description_zh'])
    assert.match(meta[field], /[一-鿿]/)
  for (const field of ['display_name_en', 'description_en'])
    assert.match(meta[field], /[a-z]/i)
  assert.equal(meta.name, name, '技能名称不合法')
  assert(
    typeof meta.description === 'string' &&
      /[\u4e00-\u9fff]/.test(meta.description),
    '需要中文技能描述',
  )
  const body = match[2]
  if (name === 'metaontic-copywriter') {
    assert.equal(meta.display_name, '软文写作助手')
    assert(body.trim().startsWith('# 软文写作助手'))
    assert(
      !/\{\{|\$\{|<%|METAONTIC_API_KEY|https?:|\b(?:MCP|node|connector|API)\b/i.test(
        text,
      ),
      '写作技能含模板或外部依赖',
    )
    return meta
  }
  assert(
    body.trim() &&
      body.includes('media_health_check') &&
      body.includes('node scripts/index.mjs'),
    '缺少技能正文或工具脚本说明',
  )
  assert(
    !/\{\{|\$\{|<%|METAONTIC_API_KEY|Authorization:\s*Bearer/i.test(text),
    '未替换模板或含凭证字段',
  )
  for (const [, path] of body.matchAll(/\]\(([^)]+)\)/g))
    assert(skillFiles.includes(path), '无效资源引用 ' + path)
  for (const [path] of body.matchAll(
    /(?:scripts|references|assets)\/[\w./-]+/g,
  ))
    assert(skillFiles.includes(path), '无效文件引用 ' + path)
  return meta
}
export function renderSkill() {
  const template = readFileSync(resolve(app, 'skill/SKILL.md'), 'utf8')
  const prompt = readFileSync(
    resolve(root, 'packages/prompts/src/common.md'),
    'utf8',
  ).trim()
  assert(
    prompt && template.split('{{COMMON_PROMPT}}').length === 2,
    '公共提示词或插槽缺失',
  )
  const text = template
    .replace('{{VERSION}}', metadata('workbuddy').version)
    .replace('{{COMMON_PROMPT}}', () => prompt)
  validateSkill(text)
  return text
}
export async function buildSkill() {
  const text = renderSkill()
  rmSync(skillDist, { recursive: true, force: true })
  for (const [file, src] of Object.entries(resources)) {
    const output = resolve(skillDist, file)
    mkdirSync(dirname(output), { recursive: true })
    copyFileSync(resolve(app, src), output)
  }
  writeFileSync(resolve(skillDist, 'SKILL.md'), text)
  const result = await build({
    entryPoints: [resolve(app, 'src/cli/index.ts')],
    outfile: resolve(skillDist, 'scripts/index.mjs'),
    platform: 'node',
    bundle: true,
    target: 'node22',
    format: 'esm',
    minifyWhitespace: true,
    metafile: true,
    tsconfig: resolve(app, 'tsconfig.json'),
  })
  for (const output of Object.values(result.metafile.outputs)) {
    for (const dep of output.imports)
      assert(dep.path.startsWith('node:'), '脚本含未打包依赖 ' + dep.path)
  }
}
