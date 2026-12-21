import { manifest } from './manifest.mjs'
import { writeFileSync, readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, rmSync, readdirSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const dir = process.cwd()
const app = basename(dirname(dir)) === 'apps'
if (!app && basename(dirname(dir)) !== 'packages')
  throw Error('请从工作区模块运行构建')
let tsup
try {
  tsup = require.resolve('tsup')
} catch (error) {
  if (error.code !== 'MODULE_NOT_FOUND') throw error
}

if (tsup) {
  const { build } = await import('tsup')
  await build({ config: 'tsup.config.ts' })
} else {
  console.warn('未安装 tsup，使用项目本地 esbuild 和 tsc 构建')
  const { build } = await import('esbuild')
  rmSync('dist', { recursive: true, force: true })
  await build({
    entryPoints: ['src/index.ts'],
    outfile: 'dist/index.js',
    platform: 'node',
    target: 'node22',
    format: 'esm',
    bundle: true,
    minifyWhitespace: app,
    packages: app ? 'bundle' : 'external',
    loader: { '.md': 'text', '.svg': 'text', '.json': 'json' },
    tsconfig: 'tsconfig.json',
  })
  if (!app) {
    execFileSync(
      process.execPath,
      [
        require.resolve('typescript/bin/tsc'),
        '-p',
        'tsconfig.json',
        '--declaration',
        '--emitDeclarationOnly',
        '--rootDir',
        'src',
        '--outDir',
        'dist',
      ],
      { stdio: 'inherit' },
    )
  }
}

const buddy = app && basename(dir) === 'workbuddy'
const target = buddy ? (process.argv[2] ?? 'all') : 'all'
if (!['all', 'skill', 'connector', 'expert'].includes(target))
  throw Error('未知构建目标')
if (buddy && (target === 'all' || target === 'expert')) {
  const { buildExpert } = await import('./expert.mjs')
  await buildExpert()
}
if (buddy && (target === 'all' || target === 'skill')) {
  const { buildSkill } = await import('./skill.mjs')
  await buildSkill()
}
if (app && (!buddy || target === 'connector')) {
  const output = buddy
    ? join(dir, '../../.preview/workbuddy/dist/connector')
    : join(dir, '../../dist', basename(dir))
  mkdirSync(output, { recursive: true })
  for (const file of readdirSync(output)) {
    if (file !== '.gitkeep')
      rmSync(join(output, file), { recursive: true, force: true })
  }
  const prompt = readFileSync(
    '../../packages/prompts/src/common.md',
    'utf8',
  ).trim()
  if (!prompt) throw Error('缺少公共提示词')
  if (basename(dir) === 'dsh')
    writeFileSync(join(output, 'AGENT.md'), prompt + '\n')

  copyFileSync('dist/index.js', join(output, 'index.js'))
  writeFileSync(
    join(output, 'package.json'),
    JSON.stringify(manifest(basename(dir)), null, 2) + '\n',
  )
  console.log(basename(dir) + ' 运行时已构建，客户端待实测')
}
if (app && basename(dir) === 'dsh') {
  const { build } = await import('esbuild')
  const output = join(dir, '../../dist/dsh')
  const writer = await build({
    write: false,
    charset: 'utf8',
    entryPoints: ['src/agents/copywriter.ts'],
    outfile: join(output, 'copywriter.js'),
    platform: 'node',
    format: 'esm',
    bundle: true,
    loader: { '.md': 'text' },
  })
  // 保留中文和换行，二次解析移除打包器自动附加的工作区路径注释。
  const { transform } = await import('esbuild')
  const readable = await transform(writer.outputFiles[0].text, {
    charset: 'utf8',
    format: 'esm',
  })
  writeFileSync(join(output, 'copywriter.js'), readable.code)
  // DSH 的浏览器模块由宿主加载器提供 React，不能打入第二份 React。
  await build({
    entryPoints: ['src/ui/settings.tsx'],
    outfile: join(output, 'client.js'),
    platform: 'browser',
    minifyWhitespace: true,
    define: {
      __MEDIA_ICON__: JSON.stringify(
        'data:image/svg+xml;base64,' +
          readFileSync('assets/icon.svg').toString('base64'),
      ),
      __MEDIA_VERSION__: JSON.stringify(manifest('dsh').version),
    },
    format: 'cjs',
    bundle: true,
    jsx: 'automatic',
    external: ['react', 'react/jsx-runtime'],
    banner: {
      js: 'window.__ModuleLoader__.load({id:"dsh-metaontic-media",factory:(require)=>{var module={exports:{}};var exports=module.exports;',
    },
    footer: { js: 'return module.exports;}});' },
  })
  copyFileSync('assets/icon.svg', join(output, 'icon.svg'))
  mkdirSync(join(output, 'locale'), { recursive: true })
  for (const lang of ['en', 'zh'])
    copyFileSync(
      'locale/' + lang + '.json',
      join(output, 'locale', lang + '.json'),
    )
  copyFileSync('cordis.patch.yml', join(output, 'cordis.patch.yml'))
}
if (buddy && target === 'connector') {
  const output = join(dir, '../../.preview/workbuddy/dist/connector')
  const meta = JSON.parse(readFileSync('connector/connector-meta.json', 'utf8'))
  const schema = JSON.parse(readFileSync('connector/token-schema.json', 'utf8'))
  const [field] = schema.fields
  if (
    schema.fields.length !== 1 ||
    field.key !== 'METAONTIC_API_KEY' ||
    field.type !== 'password' ||
    field.required !== true ||
    'defaultValue' in field
  )
    throw Error('发布表单仅允许单个无默认值的密码字段')
  writeFileSync(
    join(output, 'connector-meta.json'),
    JSON.stringify(
      { ...meta, version: manifest('workbuddy').version },
      null,
      2,
    ) + '\n',
  )
  copyFileSync('connector/token-schema.json', join(output, 'token-schema.json'))
  copyFileSync('connector/icon.png', join(output, 'icon.png'))
  const { build } = await import('esbuild')
  await build({
    entryPoints: ['src/mcp/index.ts'],
    outfile: join(output, 'mcp.mjs'),
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node22',
    plugins: [
      {
        name: 'runtime',
        setup(b) {
          b.onResolve({ filter: /^\.\.\/index\.js$/ }, (args) =>
            args.importer.endsWith('/src/mcp/index.ts')
              ? { path: './index.js', external: true }
              : undefined,
          )
        },
      },
    ],
    banner: {
      js: "#!/usr/bin/env node\nimport {createRequire as mediaRequire} from 'node:module';const require=mediaRequire(import.meta.url);",
    },
  })
  copyFileSync('connector/mcp.json', join(output, 'mcp.json'))
  const mcpPackage = join(dir, '../../.preview/workbuddy/dist/npm-mcp')
  mkdirSync(mcpPackage, { recursive: true })
  for (const file of readdirSync(mcpPackage))
    rmSync(join(mcpPackage, file), { recursive: true, force: true })
  copyFileSync(join(output, 'index.js'), join(mcpPackage, 'index.js'))
  copyFileSync(join(output, 'mcp.mjs'), join(mcpPackage, 'mcp.mjs'))
  const version = manifest('workbuddy').version
  writeFileSync(
    join(mcpPackage, 'package.json'),
    JSON.stringify(
      {
        name: 'dsh-metaontic-media-mcp',
        version,
        description: 'MetaOntic AI WorkBuddy MCP server for image generation',
        type: 'module',
        engines: { node: '22.x' },
        bin: { 'dsh-metaontic-media-mcp': './mcp.mjs' },
        files: ['index.js', 'mcp.mjs'],
      },
      null,
      2,
    ) + '\n',
  )
  for (const file of ['index.js', 'mcp.mjs', 'package.json'])
    rmSync(join(output, file), { force: true })
}
