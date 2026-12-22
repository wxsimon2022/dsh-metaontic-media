import { test, expect, vi } from 'vitest'
import { modelTools } from '../packages/tools/src/system/models.ts'
import { renderArticleHtml } from '@metaontic/media-core'
const tool = modelTools.find((t) => t.name === 'media_model_list')
test('模型可见性按需检查，不泄露其他模型，不把可见性当调用权限', async () => {
  const testConnection = vi.fn()
  const ctx = { config: { configured: true }, testConnection }
  const local = await tool.execute({}, ctx)
  expect(testConnection).not.toHaveBeenCalled()
  testConnection.mockResolvedValueOnce({
    success: true,
    models: [local.models[0].id, 'private-model'],
  })
  const check = () => tool.execute({ checkAvailability: true }, ctx)
  const result = await check()
  expect(result.models.map((m) => m.accountVisibility)).toEqual([
    'visible',
    'not_listed',
  ])
  expect(result.models[0].invocationVerified).toBe(false)
  expect(JSON.stringify(result)).not.toContain('private-model')
  testConnection.mockRejectedValueOnce(Error('offline'))
  expect((await check()).models[0].accountVisibility).toBe('unverified')
  ctx.config.configured = false
  expect((await check()).availabilityStatus).toBe('CONFIG_MISSING')
  expect(testConnection).toHaveBeenCalledTimes(2)
})
test('离线文章标题、引文和分隔线安全渲染', () => {
  const html = renderArticleHtml(
    '# 民勤 & 绿洲\n\n> **采访** <script>\n\n---\n\n正文',
  )
  expect(html).toContain('<title>民勤 &amp; 绿洲</title>')
  expect(html).toContain(
    '<blockquote><strong>采访</strong> &lt;script&gt;</blockquote>',
  )
  expect(html).toContain('<hr>')
})
