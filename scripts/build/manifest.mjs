import { products } from './products.mjs'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { readProject } from '../version/version-utils.mjs'

export function metadata(platform) {
  assert(['dsh', 'workbuddy'].includes(platform))
  const root = import.meta.dirname + '/../..'
  const { pkg: project } = readProject(root)
  const app = JSON.parse(
    readFileSync(root + '/apps/' + platform + '/package.json', 'utf8'),
  )
  app.version = project.version
  app.engines = { node: project.engines.node }
  assert.equal(
    app.name,
    platform === 'dsh' ? 'dsh-metaontic-media' : '@metaontic/media-workbuddy',
  )
  return app
}

export function manifest(platform) {
  const app = metadata(platform)
  const fields = [
    'name',
    'version',
    'description',
    'type',
    'keywords',
    'author',
    'license',
    'repository',
    'homepage',
    'bugs',
    'engines',
    'peerDependencies',
    'peerDependenciesMeta',
    'dsh',
  ]
  const result = Object.fromEntries(
    fields.filter((key) => key in app).map((key) => [key, app[key]]),
  )
  if (platform === 'workbuddy') result.private = true
  // 普通依赖随入口打入单文件，只有宿主提供的 peer 留在清单。
  for (const [name, range] of Object.entries(app.peerDependencies ?? {})) {
    assert(
      !name.startsWith('@metaontic/media-') &&
        !/^(workspace:|file:|link:|portal:|[./])/.test(range),
      '宿主依赖不得引用本地包',
    )
  }
  return {
    ...result,
    main: './index.js',
    exports: {
      '.': { import: './index.js', default: './index.js' },
      ...(platform === 'dsh'
        ? {
            ...Object.fromEntries(
              [...products.experts.keys()].map((id) => [
                './' + id,
                './' + id + '.js',
              ]),
            ),
            './icon': './icon.svg',
            './locale/*.json': './locale/*.json',
            './client': './client.js',
            './package.json': './package.json',
          }
        : {}),
    },
    files:
      platform === 'dsh'
        ? [
            'index.js',
            ...[...products.experts.keys()].map((id) => id + '.js'),
            'client.js',
            'icon.svg',
            'locale/en.json',
            'locale/zh.json',
            'AGENT.md',
            'README.md',
            'cordis.patch.yml',
          ]
        : ['connector-meta.json', 'token-schema.json', 'icon.png', 'mcp.json'],
  }
}
