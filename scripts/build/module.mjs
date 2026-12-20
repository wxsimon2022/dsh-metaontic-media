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

if (app) {
  const output = join(dir, '../../dist', basename(dir))
  mkdirSync(output, { recursive: true })
  for (const file of readdirSync(output)) {
    if (file !== '.gitkeep')
      rmSync(join(output, file), { recursive: true, force: true })
  }
  copyFileSync('dist/index.js', join(output, 'index.js'))
  writeFileSync(
    join(output, 'package.json'),
    JSON.stringify(manifest(basename(dir)), null, 2) + '\n',
  )
  console.log(basename(dir) + ' 本地测试入口已构建，真实宿主入口尚未接入')
}
if (app && basename(dir) === 'dsh') {
  const { build } = await import('esbuild')
  const output = join(dir, '../../dist/dsh')
  // DSH 的浏览器模块由宿主加载器提供 React，不能打入第二份 React。
  await build({
    entryPoints: ['src/ui/settings.tsx'],
    outfile: join(output, 'client.js'),
    platform: 'browser',
    format: 'cjs',
    bundle: true,
    jsx: 'automatic',
    external: ['react', 'react/jsx-runtime'],
    banner: {
      js: 'window.__ModuleLoader__.load({id:"dsh-metaontic-media",factory:(require)=>{var module={exports:{}};var exports=module.exports;',
    },
    footer: { js: 'return module.exports;}});' },
  })
  copyFileSync('cordis.patch.yml', join(output, 'cordis.patch.yml'))
}
if (app && basename(dir) === 'workbuddy') {
  const output = join(dir, '../../dist/workbuddy')
  const meta = JSON.parse(readFileSync('connector-meta.json', 'utf8'))
  const schema = JSON.parse(readFileSync('token-schema.json', 'utf8'))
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
  copyFileSync('token-schema.json', join(output, 'token-schema.json'))
  copyFileSync('assets/icon.svg', join(output, 'icon.svg'))
  console.log(
    'WorkBuddy 开发产物：缺少 stdio MCP Server，不能直接安装为完整连接器。',
  )
}
