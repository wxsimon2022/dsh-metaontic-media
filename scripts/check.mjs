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
  core: [...base, 'prompts'],
}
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
        name === 'dsh-metaontic-media' ||
        name.startsWith('@metaontic/') ||
        range.startsWith('workspace:')
      ) {
        if (!names.includes(name) || range !== 'workspace:*')
          throw Error(dir + ' → ' + name)
      }
    }
  }
  for (const file of globSync(dir + '/src/**/*.{ts,js,mts,mjs,tsx}')) {
    const source = ts.createSourceFile(
      file,
      readFileSync(file, 'utf8'),
      ts.ScriptTarget.Latest,
    )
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
      )
        return
      if (dir === 'apps/dsh' && path === 'react' && file.endsWith('.tsx'))
        return
      if (names.includes(path) && pkg.dependencies?.[path]) return
      if (path === 'zod' && pkg.dependencies?.zod) return
      if (path === 'vitest' && file.endsWith('.test.ts')) return
      if (dir.startsWith('apps/') && path.startsWith('node:')) return
      throw Error(file + ' → ' + path)
    }
    function visit(node) {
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
        id === 'core' &&
        ts.isIdentifier(node) &&
        ['process', 'fetch', 'Deno', 'Bun'].includes(node.text)
      )
        throw Error(file + ' 禁止宿主 API ' + node.text)
      ts.forEachChild(node, visit)
    }
    visit(source)
  }
}
