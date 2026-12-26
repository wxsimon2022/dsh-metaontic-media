import { existsSync, globSync, readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'

const targets = {
  mcp: ['dist/mcp', 'apps/mcp/dist'],
  education: ['dist/education'],
  dsh: ['dist/dsh', 'apps/dsh/dist'],
  workbuddy: ['dist/workbuddy', 'apps/workbuddy/dist'],
}
const target = process.argv[2]
if (target && target !== 'all' && !Object.hasOwn(targets, target))
  throw new Error('未知清理目标：' + target)

const selected = target && target !== 'all' ? [target] : Object.keys(targets)
for (const product of selected) {
  for (const [index, path] of targets[product].entries()) {
    if (!existsSync(path)) continue
    if (index === 0 && (product === 'dsh' || product === 'workbuddy')) {
      for (const entry of readdirSync(path))
        if (entry !== '.gitkeep')
          rmSync(join(path, entry), { recursive: true, force: true })
    } else rmSync(path, { recursive: true, force: true })
  }
}

if (!target || target === 'all')
  for (const path of globSync('packages/*/dist'))
    rmSync(path, { recursive: true, force: true })

// releases/ 是版本历史库，任何 clean 命令都不能修改其中的归档。
console.log('已清理构建目录；releases 历史归档未改动。')
