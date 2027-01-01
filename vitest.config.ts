import { defineConfig } from 'vitest/config'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const { paths } = JSON.parse(
  readFileSync('tsconfig.json', 'utf8'),
).compilerOptions
export default defineConfig({
  resolve: {
    alias: Object.fromEntries(
      Object.keys(paths).map((name) => [name, resolve(paths[name][0])]),
    ),
  },
  plugins: [
    {
      name: 'markdown-text',
      enforce: 'pre',
      resolveId(id) {
        if (id === '@resvg/resvg-wasm/index_bg.wasm') return '\0design-wasm'
      },
      load(id) {
        if (id === '\0design-wasm')
          return (
            'export default Buffer.from("' +
            readFileSync(
              'packages/core/node_modules/@resvg/resvg-wasm/index_bg.wasm',
            ).toString('base64') +
            '","base64")'
          )
        if (id.endsWith('.md'))
          return 'export default ' + JSON.stringify(readFileSync(id, 'utf8'))
      },
    },
  ],
  test: {
    include: process.argv.some((a) =>
      ['tests/contracts', 'tests/compatibility'].includes(a),
    )
      ? ['tests/{contracts,compatibility}/**/*.test.ts']
      : [
          'packages/**/*.test.ts',
          'apps/mcp/tests/**/*.test.ts',
          'tests/*.test.{ts,mjs}',
          'tests/experts/**/*.test.ts',
        ],
  },
})
