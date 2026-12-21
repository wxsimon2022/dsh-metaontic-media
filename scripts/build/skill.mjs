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
  'scripts/image-generate.mjs',
  ...Object.keys(resources),
].sort()
export const imageInstructions = readFileSync(
  resolve(app, 'skills/image-cli.md'),
  'utf8',
).trim()
export function validateSkill(text) {
  const match = /^---\r?\n([\s\S]+?)\r?\n---\r?\n([\s\S]*)$/.exec(text)
  assert(match, 'SKILL.md 须以 YAML 头开始，禁止 BOM')
  const meta = load(match[1], { schema: JSON_SCHEMA })
  assert.deepEqual(Object.keys(meta ?? {}).sort(), [
    'author',
    'description',
    'description_en',
    'description_zh',
    'display_name',
    'display_name_en',
    'name',
    'version',
  ])
  assert.equal(meta.author, 'MetaOntic')
  assert.equal(meta.version, metadata('workbuddy').version)
  for (const field of ['display_name', 'description_zh'])
    assert.match(meta[field], /[一-鿿]/)
  for (const field of ['display_name_en', 'description_en'])
    assert.match(meta[field], /[a-z]/i)
  assert.equal(meta.name, 'metaontic-media', '技能名称不合法')
  assert(
    typeof meta.description === 'string' &&
      /[\u4e00-\u9fff]/.test(meta.description),
    '需要中文技能描述',
  )
  const suffix = '\n\n' + imageInstructions + '\n'
  assert(text.endsWith(suffix), '缺少生图脚本说明')
  const body = match[2].slice(0, -suffix.length)
  const main = text.slice(0, -suffix.length)
  assert(
    !/\{\{|\$\{|<%|Authorization:\s*Bearer/i.test(text),
    '模板未解析或包含凭证',
  )
  const writer = body.split('## 软文写作')[1]?.split('## 本机健康检查')[0]
  assert(
    writer?.includes('image_generate') &&
      !/METAONTIC_API_KEY|https?:|npx|fetch\(|Authorization:\s*Bearer/i.test(
        writer,
      ),
    '写作规则缺失或含外部依赖',
  )
  assert(
    body.trim() &&
      body.includes('media_health_check') &&
      body.includes('node scripts/index.mjs'),
    '缺少技能正文或工具脚本说明',
  )
  assert(
    !/\{\{|\$\{|<%|METAONTIC_API_KEY|Authorization:\s*Bearer/i.test(main),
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
export function renderSkill(copywriterPrompt) {
  const template = readFileSync(resolve(app, 'skill/SKILL.md'), 'utf8')
  const prompt = readFileSync(
    resolve(root, 'packages/prompts/src/common.md'),
    'utf8',
  ).trim()
  assert(
    prompt && template.split('{{COMMON_PROMPT}}').length === 2,
    '公共提示词或插槽缺失',
  )
  const text =
    template
      .replace('{{VERSION}}', metadata('workbuddy').version)
      .replace('{{COMMON_PROMPT}}', () => prompt)
      .replace('{{COPYWRITER}}', () => copywriterPrompt)
      .trimEnd() +
    '\n\n' +
    imageInstructions +
    '\n'
  validateSkill(text)
  return text
}
export async function buildSkill(outputDir = skillDist) {
  const { copywriterPrompt } =
    await import('../../packages/prompts/dist/index.js')
  const text = renderSkill(copywriterPrompt)
  rmSync(outputDir, { recursive: true, force: true })
  for (const [file, src] of Object.entries(resources)) {
    const output = resolve(outputDir, file)
    mkdirSync(dirname(output), { recursive: true })
    copyFileSync(resolve(app, src), output)
  }
  writeFileSync(resolve(outputDir, 'SKILL.md'), text)
  await buildScript(outputDir, 'index')
  await buildScript(outputDir, 'image-generate')
}
export async function buildScript(dir, name) {
  const result = await build({
    entryPoints: [resolve(app, 'src/cli/' + name + '.ts')],
    outfile: resolve(dir, 'scripts/' + name + '.mjs'),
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
