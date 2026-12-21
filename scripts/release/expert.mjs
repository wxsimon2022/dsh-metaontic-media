import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  copyFileSync,
  readdirSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
} from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { buildExpert, expertDist, expertFiles } from '../build/expert.mjs'
import { validateExpert } from './validate-expert.mjs'
import { metadata } from '../build/manifest.mjs'
import {
  articleIllustrationPrompt,
  articleWritingPrompt,
  copywriterPrompt,
  copywriterBrand,
  imageCreationPrompt,
} from '../../packages/prompts/dist/index.js'

const promptResources = {
  copywriterBrand,
  articleWritingPrompt,
  imageCreationPrompt,
  articleIllustrationPrompt,
  copywriterPrompt,
}

const action = process.argv[2]
assert(['pack', 'verify'].includes(action))
const version = metadata('workbuddy').version
const out = resolve('releases/workbuddy/experts')
const filename = 'metaontic-media-' + version + '.zip'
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
  )
}
try {
  // 独立重建参考文件，避免把过期的脚本、清单或本地增补文件带入提交包。
  await buildExpert(expected)
  inspect(expertDist)
  if (action === 'pack')
    execFileSync('zip', ['-Xq', archive, ...expertFiles], { cwd: expertDist })
  else copyFileSync(join(out, filename), archive)
  const names = execFileSync('unzip', ['-Z1', archive], { encoding: 'utf8' })
    .trimEnd()
    .split('\n')
    .sort()
  assert.deepEqual(names, expertFiles)
  const unpacked = join(temp, 'unpacked')
  execFileSync('unzip', ['-q', archive, '-d', unpacked])
  inspect(unpacked)
  if (action === 'pack') {
    mkdirSync(out, { recursive: true })
    for (const entry of readdirSync(out, { withFileTypes: true }))
      if (
        entry.isFile() &&
        /^(?:metaontic-media|metaontic-copywriter)-.*\.zip$/.test(entry.name)
      )
        rmSync(join(out, entry.name))
    copyFileSync(archive, join(out, filename))
  }
  console.log(
    join(out, filename),
    names.length + ' 个文件，SHA-512',
    createHash('sha512').update(readFileSync(archive)).digest('hex'),
  )
} finally {
  rmSync(temp, { recursive: true, force: true })
}
