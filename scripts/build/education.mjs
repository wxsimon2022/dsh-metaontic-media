import { build } from 'esbuild'
import { writeFileSync, copyFileSync, readFileSync, chmodSync } from 'node:fs'
const root = JSON.parse(readFileSync('package.json', 'utf8'))
const app = JSON.parse(readFileSync('apps/mcp/package.json', 'utf8'))
const name = 'metaontic-education-mcp'
const out = 'dist/education'
await build({
  entryPoints: ['apps/mcp/src/education/index.ts'],
  platform: 'node',
  target: 'node22',
  bundle: true,
  format: 'esm',
  external: ['playwright-core'],
  banner: {
    js: '#!/usr/bin/env node\nimport {createRequire as educationRequire} from "node:module"; const require=educationRequire(import.meta.url)',
  },
  outfile: out + '/index.js',
  tsconfig: 'tsconfig.json',
  loader: { '.md': 'text' },
})
const path = out + '/index.js'
writeFileSync(
  path,
  readFileSync(path, 'utf8').replaceAll('__EDUCATION_VERSION__', root.version),
)
chmodSync(path, 0o755)
copyFileSync('apps/mcp/education.md', out + '/README.md')
writeFileSync(
  out + '/package.json',
  JSON.stringify(
    {
      name,
      version: root.version,
      description: 'Optional Unischool classroom evidence tools for MetaOntic',
      bin: { [name]: './index.js' },
      type: 'module',
      engines: { node: '>=22' },
      files: ['index.js', 'README.md'],
      dependencies: { 'playwright-core': app.dependencies['playwright-core'] },
    },
    null,
    2,
  ),
)
