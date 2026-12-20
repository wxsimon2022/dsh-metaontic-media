import { existsSync, globSync, readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'

const platforms = ['dsh', 'workbuddy']
const target = process.argv[2]
if (target && !platforms.includes(target)) throw Error('未知平台')
for (const id of target ? [target] : platforms) {
  rmSync(join('apps', id, 'dist'), { recursive: true, force: true })
  for (const base of ['dist', 'releases']) {
    const dir = join(base, id)
    if (!existsSync(dir)) continue
    for (const file of readdirSync(dir))
      if (file !== '.gitkeep')
        rmSync(join(dir, file), { recursive: true, force: true })
  }
}
if (!target)
  for (const path of globSync('packages/*/dist'))
    rmSync(path, { recursive: true, force: true })
