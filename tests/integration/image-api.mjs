// 仅由测试进程显式预载，拦截所有网络请求，生产包不提供模拟开关。
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { mockVideo } from '../fixtures/mock-video.mjs'
const videoApi =
  'https://ai.bileego.com/doubao/api/v3/contents/generations/tasks'
const videoArtifact = 'https://ai.bileego.com/mock-video'
let videoSubmits = 0
const base = 'https://ai.bileego.com/v1/tasks/'
const artifact = 'https://ai.bileego.com/image'
let submitted = 0
let activeTask = ''
let asyncPolls = 0
globalThis.fetch = async (url, options) => {
  if (url === videoArtifact) {
    assert.equal(options.headers, undefined)
    return new Response(mockVideo)
  }
  if (url === videoApi) {
    assert.equal(options.method, 'POST')
    assert.equal(
      options.headers.Authorization,
      'Bearer ' + process.env.METAONTIC_API_KEY,
    )
    const body = JSON.parse(options.body)
    assert.equal(body.model, 'doubao-seedance-2-0-mini-260615')
    assert.equal(body.ratio, '9:16')
    assert.equal(body.duration, 5)
    assert.equal(body.resolution, '480p')
    assert.equal(body.generate_audio, false)
    assert.deepEqual(body.content, [{ type: 'text', text: '宣传短视频' }])
    return Response.json({ id: 'video-provider-' + ++videoSubmits })
  }
  if (url.startsWith(videoApi + '/')) {
    assert.equal(options.method, 'GET')
    assert.equal(
      options.headers.Authorization,
      'Bearer ' + process.env.METAONTIC_API_KEY,
    )
    return Response.json({
      status: 'succeeded',
      content: { video_url: videoArtifact },
    })
  }
  if (url === artifact) {
    assert.equal(options.headers, undefined)
    return new Response(
      readFileSync(new URL('../fixtures/sample-image.png', import.meta.url)),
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
                  new URL('../fixtures/sample-image.png', import.meta.url),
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
