import { globSync, readFileSync } from 'node:fs'
import { dirname, resolve, sep } from 'node:path'
import ts from 'typescript'

const base = ['contracts', 'shared']
const allowed = {
  contracts: [],
  shared: ['contracts'],
  sdk: base,
  tools: [...base, 'core'],
  prompts: [],
  core: base,
}
const edges = new Map()
const host = /^(@deepseek-ai\/|@modelcontextprotocol\/|dsh-|@workbuddy\/)/
for (const manifest of globSync([
  'packages/*/package.json',
  'apps/*/package.json',
])) {
  const dir = dirname(manifest)
  const pkg = JSON.parse(readFileSync(dir + '/package.json', 'utf8'))
  const id = pkg.name.slice('@metaontic/media-'.length)
  const targets = dir.startsWith('apps/') ? Object.keys(allowed) : allowed[id]
  if (!targets) throw Error('缺少依赖规则 ' + dir)
  const names = targets.map((name) => '@metaontic/media-' + name)
  for (const deps of [
    pkg.dependencies,
    pkg.devDependencies,
    pkg.peerDependencies,
    pkg.optionalDependencies,
  ]) {
    for (const [name, range] of Object.entries(deps ?? {})) {
      if (
        dir.startsWith('packages/') &&
        [name, range.replace(/^npm:/, '')].some((v) => host.test(v))
      )
        throw Error(manifest + ' → ' + name + ' 公共模块禁止宿主 SDK')
      if (/^(file:|link:|portal:|\.\.)/.test(range))
        throw Error(manifest + ' → ' + name + ' 禁止本地路径依赖')
      if (
        name === 'dsh-metaontic-media' ||
        name.startsWith('@metaontic/') ||
        range.startsWith('workspace:')
      ) {
        if (!names.includes(name) || range !== 'workspace:*')
          throw Error(
            manifest + ' → ' + name + ' 超出依赖白名单或未使用 workspace:*',
          )
      }
    }
  }
  for (const file of globSync(
    dir + '/src/**/*.{ts,js,mts,mjs,tsx,cts,cjs,jsx}',
  )) {
    const source = ts.createSourceFile(
      file,
      readFileSync(file, 'utf8'),
      ts.ScriptTarget.Latest,
      true,
    )
    const imports = []
    edges.set(resolve(file), imports)
    function check(spec) {
      if (!spec || !ts.isStringLiteralLike(spec))
        throw Error(file + ' 禁止动态路径')
      const path = spec.text
      // 仅应用组装入口可读取根清单中的统一版本。
      if (
        dir.startsWith('apps/') &&
        file.endsWith('/src/bootstrap/create-app.ts') &&
        path === '../../../../package.json'
      )
        return
      if (
        path.startsWith('.') &&
        resolve(dirname(file), path).startsWith(resolve(dir) + sep)
      ) {
        imports.push(
          resolve(dirname(file), path).replace(
            /\.(m|c)?js$/,
            (_, prefix) => '.' + (prefix ?? '') + 'ts',
          ),
        )
        return
      }
      if (
        dir.startsWith('apps/') &&
        path.startsWith('@modelcontextprotocol/sdk/') &&
        pkg.dependencies?.['@modelcontextprotocol/sdk']
      )
        return
      if (
        file === 'packages/sdk/src/image/artifact.ts' &&
        ['node:https', 'node:dns/promises'].includes(path)
      )
        return
      if (
        dir === 'packages/core' &&
        ((['fast-png', 'jpeg-js', 'fflate'].includes(path) &&
          pkg.dependencies?.[path]) ||
          (file === 'packages/core/src/image/typography.ts' &&
            ['@resvg/resvg-wasm', '@resvg/resvg-wasm/index_bg.wasm'].includes(
              path,
            ) &&
            pkg.dependencies?.['@resvg/resvg-wasm']))
      )
        return
      if (
        [
          'apps/mcp/src/education/unischool.ts',
          'apps/mcp/src/education/board.ts',
        ].includes(file) &&
        path === 'playwright-core' &&
        pkg.dependencies?.[path]
      )
        return
      if (
        file === 'apps/mcp/src/education/deck.ts' &&
        ['fflate', 'pptxgenjs'].includes(path) &&
        pkg.dependencies?.[path]
      )
        return
      if (
        file === 'apps/mcp/src/education/word.ts' &&
        path === 'fflate' &&
        pkg.dependencies?.[path]
      )
        return
      if (path === 'zod/v4' && pkg.dependencies?.zod) return
      if (dir === 'apps/dsh' && path === 'react' && file.endsWith('.tsx'))
        return
      if (names.includes(path) && pkg.dependencies?.[path]) return
      if (path === 'zod' && pkg.dependencies?.zod) return
      if (path === 'vitest' && file.endsWith('.test.ts')) return
      if (dir.startsWith('apps/') && path.startsWith('node:')) return
      throw Error(file + ' → ' + path + ' 越界依赖、内部源码或未声明的包')
    }
    function visit(node) {
      if (!file.endsWith('.test.ts')) {
        if (
          ts.isStringLiteralLike(node) &&
          node.text.includes('https://ai.bileego.com/v1') &&
          file !== 'packages/shared/src/constants/api.ts'
        )
          throw Error(file + ' 必须引用统一 API 地址')
        if (
          dir.startsWith('packages/') &&
          ts.isIdentifier(node) &&
          ['XMLHttpRequest', 'WebSocket', 'EventSource', 'navigator'].includes(
            node.text,
          )
        )
          throw Error(file + ' 禁止绕过 SDK 访问网络')
        if (
          ['contracts', 'shared', 'prompts'].includes(id) &&
          ts.isClassDeclaration(node) &&
          /(Service|Client|Controller|ToolRegistry)$/.test(
            node.name?.text ?? '',
          )
        )
          throw Error(file + ' 禁止在基础模块编排业务')
        if (
          id === 'contracts' &&
          (ts.isClassDeclaration(node) ||
            (ts.isFunctionDeclaration(node) && node.body))
        )
          throw Error(file + ' 契约禁止服务实现')
        if (
          id === 'sdk' &&
          ts.isStringLiteralLike(node) &&
          /^doubao-(seedream|seedance)-/.test(node.text)
        )
          throw Error(file + ' 请复用公共模型配置')
        if (
          dir.startsWith('apps/') &&
          ts.isCallExpression(node) &&
          node.expression.getText(source) === 'fetch' &&
          node.arguments[0]?.getText(source).includes('METAONTIC_BASE_URL')
        )
          throw Error(file + ' 模型请求必须通过 SDK')
      }
      if (node.moduleSpecifier) check(node.moduleSpecifier)
      if (ts.isImportTypeNode(node)) check(node.argument.literal)
      if (ts.isExternalModuleReference(node)) check(node.expression)
      if (
        ts.isCallExpression(node) &&
        (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
          node.expression.text === 'require')
      )
        check(node.arguments[0])
      if (
        dir.startsWith('packages/') &&
        ts.isIdentifier(node) &&
        ([
          'process',
          'Deno',
          'Bun',
          'localStorage',
          'sessionStorage',
          'window',
          'globalThis',
        ].includes(node.text) ||
          (node.text === 'fetch' && id !== 'sdk'))
      )
        throw Error(file + ' 禁止宿主 API ' + node.text)
      if (dir.startsWith('packages/') && !file.endsWith('.test.ts')) {
        if (
          ts.isMetaProperty(node) ||
          (ts.isStringLiteralLike(node) &&
            ['METAONTIC_API_KEY', 'process'].includes(node.text))
        )
          throw Error(file + ' 禁止读取平台配置 ' + node.getText(source))
        if (
          ts.isStringLiteralLike(node) &&
          /^(dsh|workbuddy)$/i.test(node.text) &&
          !ts.isLiteralTypeNode(node.parent)
        )
          throw Error(file + ' 禁止平台分支 ' + node.text)
      }
      ts.forEachChild(node, visit)
    }
    visit(source)
  }
}

const done = new Set(),
  stack = new Set()
function walk(file) {
  if (done.has(file)) return
  if (stack.has(file)) throw Error('循环依赖 ' + [...stack, file].join(' → '))
  stack.add(file)
  for (const spec of edges.get(file) ?? []) {
    const target = [
      spec,
      spec.replace(/\.ts$/, '.tsx'),
      ...['ts', 'tsx', 'js', 'mts', 'cts', 'mjs', 'cjs', 'jsx'].flatMap((x) => [
        spec + '.' + x,
        spec + '/index.' + x,
      ]),
      spec.replace(/ts$/, 'js'),
    ].find((f) => edges.has(f))
    if (target) walk(target)
  }
  stack.delete(file)
  done.add(file)
}
for (const file of edges.keys()) walk(file)
