// 仅由测试进程显式预载，拦截所有网络请求，生产包不提供模拟开关。
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const base = 'https://ai.bileego.com/v1/tasks/'
const artifact = 'https://ai.bileego.com/image'
let submitted = 0
let activeTask = ''
let asyncPolls = 0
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
    return Response.json({ data: [{ id: 'doubao-seedream-5-5-261028' }] })
  }
  assert.equal(
    options.headers.Authorization,
    'Bearer ' + process.env.METAONTIC_API_KEY,
  )
  if (url === base + 'doubao') {
    submitted++
    assert(submitted <= 10)
    assert.equal(options.method, 'POST')
    assert.deepEqual(JSON.parse(options.body), {
      model: 'doubao-seedream-5-5-261028',
      prompt: JSON.parse(options.body).prompt,
      ...([3, 9].includes(submitted)
        ? {
            image: [
              'data:image/png;base64,' +
                readFileSync(
                  new URL(
                    '../../apps/workbuddy/experts/copywriter/assets/expert.png',
                    import.meta.url,
                  ),
                ).toString('base64'),
            ],
          }
        : {}),
      size: [
        '864x1152',
        '1024x1024',
        '1024x1024',
        '1024x1024',
        '1424x800',
        '800x1424',
        '2816x1584',
        '1024x1024',
        '1024x1024',
        '1024x1024',
      ][submitted - 1],
      n: 1,
      response_format: 'url',
      watermark: false,
    })
    activeTask = 'test-task-' + submitted
    return Response.json({ task_id: activeTask })
  }
  assert.equal(options.method, 'GET')
  if (url === base + activeTask)
    return Response.json({
      status:
        activeTask === 'test-task-10' && ++asyncPolls === 1
          ? 'running'
          : 'completed',
    })
  assert.equal(url, base + activeTask + '/artifacts')
  return Response.json({
    artifacts: [{ type: 'image', content_url: artifact }],
  })
}
