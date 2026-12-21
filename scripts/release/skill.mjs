import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomUUID, createHash } from 'node:crypto'
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  lstatSync,
  rmSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { manifest } from '../build/manifest.mjs'
import {
  skillDist,
  skillFiles,
  renderSkill,
  validateSkill,
  resources,
} from '../build/skill.mjs'
import { copywriterPrompt } from '../../packages/prompts/dist/index.js'
const action = process.argv[2]
assert(['pack', 'verify'].includes(action))
const { version } = manifest('workbuddy')
const out = resolve('releases/workbuddy')
const filename = 'metaontic-media-skill-' + version + '.zip'
const archive = join(out, filename)
function inspect(dir) {
  const entries = readdirSync(dir, { recursive: true })
    .map((path) => path.replaceAll('\\', '/'))
    .sort()
  assert.deepEqual(
    entries,
    [...skillFiles, 'scripts', 'assets', 'references'].sort(),
    '技能文件集不符',
  )
  for (const name of entries) {
    const path = join(dir, name)
    const info = lstatSync(path)
    assert(!info.isSymbolicLink())
    if (info.isDirectory()) continue
    assert(info.isFile() && info.size > 0)
    const bytes = readFileSync(path)
    const text = new TextDecoder('utf-8', {
      fatal: true,
      ignoreBOM: true,
    }).decode(bytes)
    assert(
      !/-----BEGIN .*PRIVATE KEY-----|sk-[a-z0-9_-]{20,}|(?:api[_-]?key|authorization|token)["']?\s*[:=]\s*["'][^"']{8,}["']|@metaontic\/media-|workspace:|\/Users\/|apps\/dsh|createDshApp/i.test(
        text,
      ),
      '检测到凭证或工作区依赖 ' + name,
    )
    if (name !== 'scripts/index.mjs' && name !== 'scripts/image-generate.mjs')
      assert(!/\{\{|\$\{|<%/.test(text), '模板未解析 ' + name)
    if (name in resources)
      assert(
        bytes.equals(readFileSync(join('apps/workbuddy', resources[name]))),
      )
    assert(
      bytes.equals(readFileSync(join(skillDist, name))),
      '归档文件不一致 ' + name,
    )
  }
  const text = readFileSync(join(dir, 'SKILL.md'), 'utf8')
  const meta = validateSkill(text)
  assert.equal(text, renderSkill(copywriterPrompt), '请重新构建技能')
  return meta
}
const temp = mkdtempSync(join(tmpdir(), 'media-skill-'))
try {
  inspect(skillDist)
  if (action === 'pack') {
    mkdirSync(out, { recursive: true })
    for (const entry of readdirSync(out, { withFileTypes: true }))
      if (entry.isFile() && /^metaontic-media-skill-.*\.zip$/.test(entry.name))
        rmSync(join(out, entry.name))
    const zip = join(temp, filename)
    execFileSync('zip', ['-X', '-q', zip, ...skillFiles], { cwd: skillDist })
    copyFileSync(zip, archive)
  } else {
    const entries = execFileSync('unzip', ['-Z1', archive], {
      encoding: 'utf8',
    })
      .trimEnd()
      .split('\n')
      .sort()
    assert.deepEqual(entries, skillFiles, 'ZIP 根目录、大小写或文件清单错误')
    execFileSync('unzip', ['-q', archive, '-d', temp])
    console.log('解压文件', entries, 'YAML', inspect(temp))

    for (const key of ['', randomUUID()]) {
      const result = JSON.parse(
        execFileSync(process.execPath, ['scripts/index.mjs'], {
          cwd: temp,
          env: key ? { METAONTIC_API_KEY: key } : {},
          timeout: 5000,
          encoding: 'utf8',
        }),
      )
      const status = key ? 'ready' : 'unconfigured'
      assert.deepEqual(result, {
        success: true,
        data: {
          platform: 'workbuddy',
          version,
          configured: !!key,
          status,
          runtimeStatus: status,
        },
      })
      console.log('隔离脚本', JSON.stringify(result))
    }
  }
  console.log(
    archive,
    'SHA-512',
    createHash('sha512').update(readFileSync(archive)).digest('hex'),
  )
} finally {
  rmSync(temp, { recursive: true, force: true })
}
