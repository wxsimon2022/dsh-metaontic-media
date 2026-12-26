import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  existsSync,
  copyFileSync,
  lstatSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
} from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import {
  buildExpert,
  expertLayout,
  loadExpertPrompts,
} from '../build/expert.mjs'
import { validateExpert } from './validate-expert.mjs'
import { metadata } from '../build/manifest.mjs'
import { productId, expertOutput } from '../build/products.mjs'
import { expertArtifactPath, writeOnce } from './paths.mjs'

const action = process.argv[2]
assert(['pack', 'verify'].includes(action))
const version = metadata('workbuddy').version
const id = productId(process.argv.slice(3), 'expert')
const { expertFiles } = expertLayout(id)
const promptResources = await loadExpertPrompts()
const expertDist = expertOutput(id)
const out = resolve(expertArtifactPath(id))
const filename = out.split('/').at(-1)
const temp = mkdtempSync(join(tmpdir(), 'media-expert-'))
const archive = join(temp, filename)
const expected = join(temp, 'expected')
function inspect(dir) {
  const files = readdirSync(dir, { recursive: true })
    .map((path) => path.replaceAll('\\', '/'))
    .filter((path) => {
      const info = lstatSync(join(dir, path))
      assert(info.isFile() || info.isDirectory(), '禁止链接或特殊文件')
      return info.isFile()
    })
    .sort()
  assert.deepEqual(files, expertFiles)
  for (const file of files) {
    const bytes = readFileSync(join(dir, file))
    assert(
      bytes.length && bytes.equals(readFileSync(join(expected, file))),
      '文件与源码不一致，请重新构建 ' + file,
    )
  }
  validateExpert(
    (file) => readFileSync(join(dir, file)),
    promptResources,
    version,
    undefined,
    id,
  )
}
try {
  // 独立重建参考文件，避免把过期的脚本、清单或本地增补文件带入提交包。
  await buildExpert(expected, { id, prompts: promptResources })
  if (action === 'pack' || existsSync(expertDist)) inspect(expertDist)
  if (action === 'pack')
    execFileSync('zip', ['-Xq', archive, ...expertFiles], { cwd: expertDist })
  else copyFileSync(out, archive)
  const names = execFileSync('unzip', ['-Z1', archive], { encoding: 'utf8' })
    .trimEnd()
    .split('\n')
    .sort()
  assert.deepEqual(names, expertFiles)
  const unpacked = join(temp, 'unpacked')
  execFileSync('unzip', ['-q', archive, '-d', unpacked])
  inspect(unpacked)
  if (action === 'pack') {
    writeOnce(archive, out)
  }
  console.log(
    out,
    names.length + ' 个文件，SHA-512',
    createHash('sha512').update(readFileSync(archive)).digest('hex'),
  )
} finally {
  rmSync(temp, { recursive: true, force: true })
}
