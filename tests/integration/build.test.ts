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

test('WorkBuddy 仅打包连接器和专家，三个 Skill 保留在专家内部', () => {
  const { scripts, version } = JSON.parse(readFileSync('package.json', 'utf8'))
  expect(scripts['pack:workbuddy']).toContain('pack:workbuddy:connector')
  expect(scripts['pack:workbuddy']).toContain('pack:workbuddy:expert')
  expect(
    Object.keys(scripts).some((key) => /skillhub|workbuddy:skill/.test(key)),
  ).toBe(false)
  const expert = `releases/${version}/workbuddy/expert/metaontic-creator-${version}.zip`
  const entries = execFileSync('unzip', ['-Z1', expert], { encoding: 'utf8' })
  for (const skill of [
    'article-writing',
    'image-creation',
    'article-illustration',
  ])
    expect(entries).toContain(`skills/${skill}/SKILL.md`)
  expect(
    execFileSync(
      'unzip',
      [
        '-Z1',
        `releases/${version}/workbuddy/connector/metaontic-ai-${version}.zip`,
      ],
      { encoding: 'utf8' },
    ),
  ).toContain('connector-meta.json')
})
