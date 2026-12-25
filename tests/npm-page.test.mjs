import { readFileSync } from 'node:fs'
import { test, expect } from 'vitest'
import { manifest } from '../scripts/build/manifest.mjs'
import { checkNpmPage } from '../scripts/release/npm-page.mjs'

test('DSH 发行清单保留 README、仓库和问题反馈链接', () => {
  const pkg = manifest('dsh')
  const readme = readFileSync('apps/dsh/README.md', 'utf8')
  checkNpmPage(pkg, readme)
  for (const changes of [
    { files: pkg.files.filter((file) => file !== 'README.md') },
    { keywords: pkg.keywords.filter((key) => key !== 'deepseek-harness') },
    { keywords: [...pkg.keywords, 'dsh'] },
    { description: 'MetaOntic' },
    { repository: { ...pkg.repository, directory: 'apps/mcp' } },
    { homepage: 'https://example.org/' },
    { bugs: {} },
  ])
    expect(() => checkNpmPage({ ...pkg, ...changes }, readme)).toThrow()
  expect(() => checkNpmPage(pkg, '# old')).toThrow('README 与源码不一致')
})

test.each([
  ['apps/mcp/README.md', 'metaontic-media-mcp'],
  ['apps/mcp/education.md', 'metaontic-education-mcp'],
])('独立 MCP 文档 %s 的 npx 示例使用对应包与精确版本占位符', (file, name) => {
  const text = readFileSync(file, 'utf8')
  const blocks = Array.from(text.matchAll(/```json\n([\s\S]+?)\n```/g), (m) =>
    JSON.parse(m[1]),
  )
  const commands = blocks
    .flatMap((block) => Object.values(block.mcpServers))
    .filter((server) => server.command === 'npx')
  expect(commands).toEqual([
    { type: 'stdio', command: 'npx', args: ['-y', name + '@X.Y.Z'] },
  ])
  expect(text).toContain('## English')
})
