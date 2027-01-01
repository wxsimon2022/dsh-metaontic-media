import { load, dump } from 'js-yaml'
import { manifest } from './manifest.mjs'
import { writeFileSync, readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, rmSync, readdirSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { createRequire } from 'node:module'
import { products, connectorOutput, productId } from './products.mjs'
import { buildConnector, connectorVersions } from './connector.mjs'

const require = createRequire(import.meta.url)
const dir = process.cwd()
const app = basename(dirname(dir)) === 'apps'
if (!app && basename(dirname(dir)) !== 'packages')
  throw Error('请从工作区模块运行构建')
const buddy = app && basename(dir) === 'workbuddy'
const target = buddy ? (process.argv[2] ?? 'all') : 'all'
const selectedConnector =
  buddy && target === 'connector'
    ? productId(process.argv.slice(3), 'connector')
    : undefined
if (!['all', 'connector', 'expert'].includes(target))
  throw Error('未知构建目标')
let tsup
try {
  tsup = require.resolve('tsup')
} catch (error) {
  if (error.code !== 'MODULE_NOT_FOUND') throw error
}

if (target !== 'connector') {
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
      plugins:
        !app && basename(dir) === 'core'
          ? [
              {
                name: 'inline-renderer',
                setup(build) {
                  build.onResolve({ filter: /^@resvg\// }, (args) => ({
                    path: createRequire(join(dir, 'package.json')).resolve(
                      args.path,
                    ),
                  }))
                },
              },
            ]
          : [],
      loader: {
        '.wasm': 'binary',
        '.md': 'text',
        '.svg': 'text',
        '.json': 'json',
      },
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
}
if (buddy && (target === 'all' || target === 'expert')) {
  const { buildExpert } = await import('./expert.mjs')
  for (const id of products.experts.keys()) await buildExpert(undefined, { id })
}
if (app && (!buddy || target === 'all' || target === 'connector')) {
  const output = buddy
    ? connectorOutput(selectedConnector)
    : join(dir, '../../dist', basename(dir))
  mkdirSync(output, { recursive: true })
  for (const file of readdirSync(output)) {
    if (file !== '.gitkeep')
      rmSync(join(output, file), { recursive: true, force: true })
  }
  if (!buddy) {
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
}
if (app && basename(dir) === 'dsh') {
  const { build } = await import('esbuild')
  const output = join(dir, '../../dist/dsh')
  copyFileSync('README.md', join(output, 'README.md'))
  // 在构建期选取角色，避免每个 DSH 入口重复打入所有专家的提示词。
  const { getExpertProfile } =
    await import('../../packages/prompts/dist/index.js')
  for (const id of products.experts.keys()) {
    const profile = getExpertProfile(id)
    const writer = await build({
      write: false,
      charset: 'utf8',
      stdin: {
        contents: `import { createProfileApply } from './src/agents/register.ts'; export { inject } from './src/agents/register.ts'; export const apply = createProfileApply(${JSON.stringify(profile)});`,
        resolveDir: dir,
      },
      outfile: join(output, id + '.js'),
      platform: 'node',
      format: 'esm',
      bundle: true,
      loader: { '.md': 'text' },
    })
    // 保留中文并移除打包器自动附加的工作区路径注释。
    const { transform } = await import('esbuild')
    const readable = await transform(writer.outputFiles[0].text, {
      charset: 'utf8',
      format: 'esm',
    })
    writeFileSync(join(output, id + '.js'), readable.code)
  }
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
  const patch = load(readFileSync('cordis.patch.yml', 'utf8'))
  // 沿用已验证的 Cordis insert 结构，仅按注册表追加专家子入口。
  patch[0].insert.push(
    ...[...products.experts.values()].map((expert) => ({
      id: expert.packageId,
      name: 'dsh-metaontic-media/' + expert.id,
    })),
  )
  writeFileSync(join(output, 'cordis.patch.yml'), dump(patch))
}
if (buddy && (target === 'all' || target === 'connector')) {
  for (const id of selectedConnector
    ? [selectedConnector]
    : products.mediaConnectors.keys()) {
    const output = connectorOutput(id)
    rmSync(output, { recursive: true, force: true })
    buildConnector(output, { ...connectorVersions(), id })
  }
}
