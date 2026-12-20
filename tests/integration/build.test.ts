import { test, expect } from 'vitest'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, copyFileSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
for (const platform of ['dsh', 'workbuddy']) {
  test(platform + ' 单文件独立执行', () => {
    const dir = mkdtempSync(join(tmpdir(), 'media-'))
    try {
      copyFileSync(
        platform === 'workbuddy'
          ? '.preview/workbuddy/dist/connector/index.js'
          : 'dist/dsh/index.js',
        join(dir, 'main.mjs'),
      )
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

test('WorkBuddy 默认交付仅交付一个合并技能，SkillHub 正文一致', () => {
  const { scripts, version } = JSON.parse(readFileSync('package.json', 'utf8'))
  for (const action of ['build', 'pack', 'verify']) {
    expect(scripts[action + ':workbuddy']).not.toContain(':connector')
  }
  const bodies = []
  for (const prefix of [
    'workbuddy/metaontic-media-skill',
    'skillhub/metaontic-media',
  ]) {
    const skill = execFileSync(
      'unzip',
      ['-p', 'releases/' + prefix + '-' + version + '.zip', 'SKILL.md'],
      { encoding: 'utf8' },
    )
    bodies.push(skill.split(/^---$/m)[2])
    expect(skill).toContain('## 软文写作')
    expect(skill).toContain('node scripts/index.mjs')
    expect(skill).toContain('node scripts/image-generate.mjs')
    expect(skill).not.toMatch(/连接器|connector|\bMCP\b/i)
  }

  expect(bodies[0]).toBe(bodies[1])
})
