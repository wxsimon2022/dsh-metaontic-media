// 仅由测试进程显式预载，拦截所有网络请求，生产包不提供模拟开关。
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const base = 'https://ai.bileego.com/v1/tasks/'
const artifact = 'https://images.example.com/image'
let submitted = false
globalThis.fetch = async (url, options) => {
  if (url === artifact) {
    assert.equal(options.headers, undefined)
    return new Response(
      readFileSync(
        new URL(
          '../../apps/workbuddy/experts/copywriter/assets/expert.png',
          import.meta.url,
        ),
      ),
    )
  }
  if (url === 'https://ai.bileego.com/v1/models') {
    assert.equal(options.method, 'GET')
    return Response.json({ data: [{ id: 'doubao-seedream-5-0-pro-260628' }] })
  }
  assert.equal(
    options.headers.Authorization,
    'Bearer ' + process.env.METAONTIC_API_KEY,
  )
  if (url === base + 'doubao') {
    assert(!submitted)
    submitted = true
    assert.equal(options.method, 'POST')
    assert.deepEqual(JSON.parse(options.body), {
      model: 'doubao-seedream-5-0-pro-260628',
      prompt: '民勤蜜瓜',
      size: '864x1152',
      n: 1,
      response_format: 'url',
      watermark: false,
    })
    return Response.json({ task_id: 'test-task' })
  }
  assert.equal(options.method, 'GET')
  if (url === base + 'test-task') return Response.json({ status: 'completed' })
  assert.equal(url, base + 'test-task/artifacts')
  return Response.json({
    artifacts: [{ type: 'image', content_url: artifact }],
  })
}
