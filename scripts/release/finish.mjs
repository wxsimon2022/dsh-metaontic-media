import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import {
  lstatSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
} from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { expertOutput } from '../build/products.mjs'
import { artifactPaths, educationPath, root } from './paths.mjs'
import { parseTargets, targetId, targetType } from './targets.mjs'
import { locked, pending } from './journal.mjs'
import { packTargets, verifyProduct } from './pipeline.mjs'

export function finishTargets(args) {
  const flags = args.filter((arg) => arg !== '--')
  assert(
    flags.length === 1 && flags[0].startsWith('--targets='),
    '请指定 --targets=expert:<id> 或 npm 包目标',
  )
  const keys = parseTargets(flags[0].slice(10))
  assert(
    keys.every((key) => targetType(key) !== 'connector'),
    '本地连接器只有候选 ZIP，请单独打包并保留候选目录',
  )
  return keys
}

export async function finish(keys, verify = verifyProduct) {
  // 所有目标验收通过且归档字节未变，才开始删除本次目标的工作副本。
  const outputs = keys.map((key) => {
    const archive = key === 'education' ? educationPath : artifactPaths[key]
    assert(archive && lstatSync(archive).isFile(), '缺少正式归档')
    const dir =
      targetType(key) === 'expert'
        ? expertOutput(targetId(key))
        : join(root, 'dist', key)
    assert(
      realpathSync(dir) === dir && lstatSync(dir).isDirectory(),
      '构建目录异常',
    )
    assert(realpathSync(archive) === archive, '归档路径不能包含链接')
    return {
      key,
      dir,
      archive,
      digest: createHash('sha512').update(readFileSync(archive)).digest('hex'),
    }
  })
  for (const { key } of outputs) await verify([key])
  for (const { archive, digest, dir } of outputs) {
    assert.equal(realpathSync(dir), dir)
    assert.equal(
      createHash('sha512').update(readFileSync(archive)).digest('hex'),
      digest,
      '验证期间归档发生变化',
    )
  }
  for (const { dir, archive } of outputs) {
    const entries = readdirSync(dir)
    if (entries.includes('.gitkeep')) {
      for (const entry of entries)
        if (entry !== '.gitkeep') rmSync(join(dir, entry), { recursive: true })
    } else rmSync(dir, { recursive: true })
    console.log('已清理', dir, '保留', archive)
  }
}
if (
  process.argv[1] &&
  pathToFileURL(process.argv[1]).href === import.meta.url
) {
  const [action, ...args] = process.argv.slice(2)
  assert(['pack', 'clean'].includes(action))
  const targets = finishTargets(args)
  await locked(false, async () => {
    assert(!pending(), '存在未完成的发版任务，请先核对 release:status')
    if (action === 'pack') await packTargets(targets)
    await finish(targets)
  })
}
