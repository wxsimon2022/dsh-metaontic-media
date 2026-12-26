import { readdirSync } from 'node:fs'
import { test, expect } from 'vitest'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, copyFileSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
for (const platform of ['dsh']) {
  test(platform + ' 单文件独立执行', () => {
    const dir = mkdtempSync(join(tmpdir(), 'media-'))
    try {
      copyFileSync('dist/dsh/index.js', join(dir, 'main.mjs'))
      const output = execFileSync(
        process.execPath,
        [resolve('tests/integration/health.mjs'), platform],
        {
          cwd: dir,
          encoding: 'utf8',
        },
      )
      expect(JSON.parse(output)).toEqual({
        status: 'disposed',
        after: {
          success: false,
          error: { code: 'RUNTIME_DISPOSED', message: '运行时已释放' },
        },
        health: {
          success: true,
          data: {
            platform,
            version: JSON.parse(readFileSync('package.json', 'utf8')).version,
            configured: true,
            status: 'ready',
            runtimeStatus: 'ready',
            toolCount: 26,
            toolContractVersion: 4,
            latestVersion: null,
            updateAvailable: null,
            versionCheckStatus: 'skipped',
            packageName:
              platform === 'dsh'
                ? 'dsh-metaontic-media'
                : 'metaontic-media-mcp',
            storageAvailable: true,
          },
        },
      })
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
}
test('提示词构建内容与源文件一致', () => {
  const output = execFileSync(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      "import {commonPrompt} from './packages/prompts/dist/index.js';console.log(commonPrompt)",
    ],
    { encoding: 'utf8' },
  )
  expect(output.trim()).toBe(
    readFileSync('packages/prompts/src/common.md', 'utf8').trim(),
  )
})

test('WorkBuddy 仅打包连接器和专家，四个 Skill 保留在专家内部', () => {
  const { scripts, version } = JSON.parse(readFileSync('package.json', 'utf8'))
  expect(scripts['pack:workbuddy']).toContain('pack:workbuddy:connector:local')
  expect(scripts['pack:workbuddy']).toContain('pack:workbuddy:expert')
  expect(
    Object.keys(scripts).some((key) => /skillhub|workbuddy:skill/.test(key)),
  ).toBe(false)
  const expert = `releases/${version}/workbuddy/expert/copywriter/metaontic-creator-${version}.zip`
  const entries = execFileSync('unzip', ['-Z1', expert], { encoding: 'utf8' })
  for (const skill of [
    'article-writing',
    'image-creation',
    'article-illustration',
    'video-creation',
  ])
    expect(entries).toContain(`skills/${skill}/SKILL.md`)
  expect(
    execFileSync(
      'unzip',
      [
        '-Z1',
        `dist/workbuddy/connector-candidate/metaontic-ai/metaontic-ai-connector-${version}-candidate.zip`,
      ],
      { encoding: 'utf8' },
    ),
  ).toContain('connector-meta.json')
})

test('WorkBuddy Connector 候选 ZIP 保留双语视频介绍、API Key 表单及精确 MCP 版本', () => {
  const { version } = JSON.parse(readFileSync('package.json', 'utf8'))
  const { version: mcpVersion } = JSON.parse(
    readFileSync('apps/mcp/package.json', 'utf8'),
  )
  const source = 'apps/workbuddy/connectors/metaontic-ai'
  const zip = `dist/workbuddy/connector-candidate/metaontic-ai/metaontic-ai-connector-${version}-candidate.zip`
  const readSource = (name: string) =>
    JSON.parse(readFileSync(join(source, name), 'utf8'))
  const readZip = (name: string) =>
    JSON.parse(execFileSync('unzip', ['-p', zip, name], { encoding: 'utf8' }))
  expect(readZip('connector-meta.json')).toEqual({
    ...readSource('connector-meta.json'),
    version,
  })
  expect(readZip('token-schema.json')).toEqual(readSource('token-schema.json'))
  expect(readZip('mcp.json').mcpServers['metaontic-ai']).toMatchObject({
    type: 'stdio',
    command: 'npx',
    args: ['-y', `metaontic-media-mcp@${mcpVersion}`],
    env: { METAONTIC_API_KEY: '${METAONTIC_API_KEY}' },
    timeout: 60000,
    npmRegistry: 'https://registry.npmjs.org/',
  })
})

test('MCP 发布文档不固化版本快照，构建保留 README 原文', () => {
  const source = readFileSync('apps/mcp/README.md', 'utf8')
  expect(readFileSync('dist/mcp/README.md', 'utf8')).toBe(source)
  for (const path of [
    'apps/mcp/README.md',
    'apps/workbuddy/experts/copywriter/README.md',
    ...readdirSync('docs/mcp', { recursive: true, encoding: 'utf8' })
      .filter((name) => name.endsWith('.md'))
      .map((name) => join('docs/mcp', name)),
  ]) {
    expect(readFileSync(path, 'utf8'), path).not.toMatch(
      /metaontic-media-mcp@v?\d|latest\s*[`:=： ]*v?\d+\.\d+\.\d+|尚未(?:包含在已发布|发布到 npm)/i,
    )
  }
})

test('DSH 发布包保留面向创作者的插件介绍', () => {
  const source = JSON.parse(readFileSync('apps/dsh/package.json', 'utf8'))
  const built = JSON.parse(readFileSync('dist/dsh/package.json', 'utf8'))
  expect(built.description).toBe(source.description)
  expect(built.description).toContain('自媒体')
  expect(built.description).toMatch(/文章|文案/)
  expect(built.description).toContain('图片')
  expect(built.description).toContain('视频')
})
