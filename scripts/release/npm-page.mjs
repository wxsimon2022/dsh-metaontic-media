import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const repo = 'https://github.com/wxsimon2022/dsh-metaontic-media'
const pages = {
  'dsh-metaontic-media': {
    source: 'apps/dsh/README.md',
    keywords: ['dsh', 'deepseek-harness', 'dsh-plugin', 'lesson-planning'],
    terms: ['DeepSeek Harness', '自媒体', '备课'],
  },
  'metaontic-media-mcp': {
    source: 'apps/mcp/README.md',
    keywords: [
      'mcp-server',
      'image-editing',
      'text-to-video',
      'image-to-video',
    ],
    terms: ['Seedream', 'Seedance', '图片', '视频'],
  },
  'metaontic-education-mcp': {
    source: 'apps/mcp/education.md',
    keywords: ['mcp-server', 'lesson-planning', 'pptx', 'docx'],
    terms: ['PPTX', 'Word', '备课'],
  },
}

// 仅校验本次构建，历史 npm 包的协议验收不依赖当前工作区的文档。
export function checkNpmPage(pkg, readme) {
  const page = pages[pkg.name]
  assert(page, '未知 npm 产品')
  assert(pkg.files.includes('README.md'), '发布清单缺少 README.md')
  assert.equal(
    readme,
    readFileSync(new URL('../../' + page.source, import.meta.url), 'utf8'),
    'npm README 与源码不一致',
  )
  assert(
    readme.includes(pkg.name) && readme.includes(repo),
    'README 缺少包名或仓库链接',
  )
  assert.doesNotMatch(readme, /\]\(\.\.?\//, 'npm README 不能依赖仓库相对路径')
  for (const term of page.terms)
    assert(pkg.description.includes(term), 'npm 简介缺少 ' + term)
  assert(
    Array.isArray(pkg.keywords) &&
      new Set(pkg.keywords).size === pkg.keywords.length,
    '关键词必须是无重复的列表',
  )
  for (const key of ['metaontic', ...page.keywords])
    assert(pkg.keywords.includes(key), 'npm 关键词缺少 ' + key)
  assert.equal(pkg.repository.type, 'git')
  assert.equal(pkg.repository.url.replace(/^git\+/, ''), repo + '.git')
  assert.equal(
    pkg.repository.directory,
    page.source.slice(0, page.source.lastIndexOf('/')),
  )
  assert.equal(pkg.bugs.url, repo + '/issues')
  assert.equal(pkg.homepage, repo + '/blob/master/' + page.source)
}
