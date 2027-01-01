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
  loader: { '.wasm': 'binary' },
  noExternal: [/.*/],
  banner: { js: '#!/usr/bin/env node' },
})
const entry = readFileSync(built, 'utf8')
assert(entry.startsWith('#!/usr/bin/env node'))
assert(entry.includes('__MCP_VERSION__'), 'MCP 版本变量缺失')
mkdirSync(output, { recursive: true })
for (const entry of readdirSync(output))
  rmSync(join(output, entry), { recursive: true, force: true })
writeFileSync(
  join(output, 'index.js'),
  entry.replaceAll('__MCP_VERSION__', project.version),
)
copyFileSync(join(source, 'README.md'), join(output, 'README.md'))
chmodSync(join(output, 'index.js'), 0o755)
assert(
  !readFileSync(join(output, 'index.js'), 'utf8').includes('__MCP_VERSION__'),
  'MCP 版本变量未解析',
)
writeFileSync(
  join(output, 'package.json'),
  JSON.stringify(
    {
      name: 'metaontic-media-mcp',
      version: project.version,
      description:
        'MetaOntic MCP server for Seedream image generation and editing, illustrated articles and Seedance text-to-video and image-to-video. 支持图片创作、图文排版和短视频生成。',
      type: 'module',
      bin: { 'metaontic-media-mcp': './index.js' },
      files: ['index.js', 'README.md'],
      engines: { node: '>=22' },
      keywords: [
        'mcp',
        'mcp-server',
        'model-context-protocol',
        'metaontic',
        'metaontic-ai',
        'ai-image-generation',
        'image-generation',
        'text-to-image',
        'image-editing',
        'seedream',
        'seedance',
        'video-generation',
        'text-to-video',
        'image-to-video',
        'content-creation',
        'article-illustration',
        'ai-media',
        'media-tools',
      ],
      homepage:
        'https://github.com/wxsimon2022/dsh-metaontic-media/blob/master/apps/mcp/README.md',
      repository: {
        type: 'git',
        directory: 'apps/mcp',
        url: 'https://github.com/wxsimon2022/dsh-metaontic-media.git',
      },
      bugs: {
        url: 'https://github.com/wxsimon2022/dsh-metaontic-media/issues',
      },
      license: 'UNLICENSED',
      publishConfig: { access: 'public' },
    },
    null,
    2,
  ) + '\n',
)
console.log('MCP npm 运行包已构建', output, project.version)
