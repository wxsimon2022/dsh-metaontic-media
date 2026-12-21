import assert from 'node:assert/strict'
import {
  chmodSync,
  copyFileSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { join } from 'node:path'
import { build } from 'tsup'
import { readProject } from '../version/version-utils.mjs'

const root = join(import.meta.dirname, '../..')
const source = join(root, 'apps/mcp')
const output = join(root, 'dist/mcp')
const { pkg: project } = readProject(root)
const built = join(source, 'dist/index.js')
await build({
  entry: [join(source, 'src/index.ts')],
  outDir: join(source, 'dist'),
  format: ['esm'],
  target: 'node22',
  platform: 'node',
  clean: true,
  dts: false,
  splitting: false,
  bundle: true,
  noExternal: [/.*/],
  banner: { js: '#!/usr/bin/env node' },
})
assert(readFileSync(built, 'utf8').startsWith('#!/usr/bin/env node'))
mkdirSync(output, { recursive: true })
for (const entry of readdirSync(output))
  rmSync(join(output, entry), { recursive: true, force: true })
copyFileSync(built, join(output, 'index.js'))
copyFileSync(join(source, 'README.md'), join(output, 'README.md'))
chmodSync(join(output, 'index.js'), 0o755)
writeFileSync(
  join(output, 'package.json'),
  JSON.stringify(
    {
      name: 'metaontic-media-mcp',
      version: project.version,
      description: 'MetaOntic AI MCP Server',
      type: 'module',
      bin: { 'metaontic-media-mcp': './index.js' },
      files: ['index.js', 'README.md'],
      engines: { node: '>=22' },
      license: 'UNLICENSED',
      publishConfig: { access: 'public' },
    },
    null,
    2,
  ) + '\n',
)
console.log('MCP npm 运行包已构建', output, project.version)
