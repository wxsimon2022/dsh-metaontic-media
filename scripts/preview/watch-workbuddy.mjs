import { spawn, spawnSync } from 'node:child_process'
import { readdirSync, statSync } from 'node:fs'
let child,
  timer,
  pending = false,
  stopping = false
function rebuild() {
  if (stopping) return
  if (child) {
    pending = true
    return
  }
  pending = false
  const preview = spawnSync(
    process.execPath,
    ['scripts/preview/workbuddy.mjs'],
    { stdio: 'inherit' },
  )
  if (preview.status !== 0) console.error('模拟预览生成失败')
  child = spawn(
    process.execPath,
    [process.env.npm_execpath, 'build:workbuddy:connector'],
    { stdio: 'inherit' },
  )
  child.once('exit', (code) => {
    child = undefined
    if (stopping) return
    if (code === 0) console.log('WorkBuddy 已重建')
    else console.error('构建失败，等待下一次修改')
    if (pending) rebuild()
  })
}
// 仅轮询输入文件，避免递归监听大量依赖和构建输出。
function fingerprint() {
  const inputs = [
    'package.json',
    'tsconfig.base.json',
    'tsconfig.json',
    'pnpm-workspace.yaml',
  ]
  function collect(dir) {
    for (const item of readdirSync(dir, { withFileTypes: true })) {
      if (['node_modules', 'dist', '.git', '.gitkeep'].includes(item.name))
        continue
      const path = dir + '/' + item.name
      if (item.isDirectory()) collect(path)
      else if (item.isFile()) inputs.push(path)
    }
  }
  for (const dir of [
    'apps/workbuddy',
    'packages',
    'scripts/build',
    'scripts/preview',
  ])
    collect(dir)
  return inputs
    .sort()
    .map(
      (path) => path + ':' + statSync(path, { throwIfNoEntry: false })?.mtimeMs,
    )
    .join('|')
}
let previous = fingerprint()
const poll = setInterval(() => {
  try {
    const next = fingerprint()
    if (previous === next) return
    previous = next
    clearTimeout(timer)
    timer = setTimeout(rebuild, 250)
  } catch (error) {
    console.error('读取监听目录失败', error.code)
  }
}, 600)
for (const signal of ['SIGINT', 'SIGTERM'])
  process.once(signal, () => {
    stopping = true
    clearTimeout(timer)
    clearInterval(poll)
    child?.kill()
  })
rebuild()
