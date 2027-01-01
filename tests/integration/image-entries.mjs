import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { readFileSync, mkdirSync, rmSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { randomUUID } from 'node:crypto'
import { mockVideo } from '../fixtures/mock-video.mjs'
const require = createRequire(
  new URL('../../apps/mcp/package.json', import.meta.url),
)
const { Client } = require('@modelcontextprotocol/sdk/client/index.js')
const {
  StdioClientTransport,
} = require('@modelcontextprotocol/sdk/client/stdio.js')
const { version } = require('../../package.json')
const root = process.argv[2]
const preload = new URL('image-api.mjs', import.meta.url).href
const name = 'image_generate'
const args = { prompt: '民勤蜜瓜', purpose: 'illustration', aspectRatio: '1:1' }
const correctionArgs = { ...args, aspectRatio: '3:4' }
const key = process.env.METAONTIC_API_KEY
assert(root && key && process.env.HOME === root)
const env = { HOME: root, USERPROFILE: root, METAONTIC_API_KEY: key }
const png = readFileSync('tests/fixtures/sample-image.png')
const videoArgs = () => ({
  requestId: randomUUID(),
  confirmed: true,
  model: 'doubao-seedance-2-0-mini-260615',
  prompt: '宣传短视频',
  aspectRatio: '9:16',
  resolution: '480p',
  duration: 5,
  generateAudio: false,
})
async function checkVideo(execute) {
  const args = videoArgs()
  const started = await execute('video_task_submit', args)
  assert.equal(started.taskId, args.requestId)
  assert.equal(started.status, 'running')
  const candidates = await execute('media_model_list', { type: 'video' })
  assert.equal(candidates.models.length, 2)
  assert.equal(
    (await execute('media_preferences_get', { type: 'video' })).systemDefault,
    args.model,
  )
  const history = await execute('media_history_list', {
    type: 'video',
    taskStatus: 'running',
  })
  assert(
    history.items.some(
      (item) => item.taskId === args.requestId && item.phase === 'queued',
    ),
  )
  const task = { taskId: args.requestId }
  const finished = await execute('video_task_get', task)
  assert.equal(finished.status, 'succeeded')
  assert.equal(finished.video.size, mockVideo.length)
  const local = await execute('media_history_get', { assetId: args.requestId })
  assert.equal(local.status, 'succeeded')
  assert.equal(local.taskId, args.requestId)
  const deliver = await execute('video_deliver', task)
  assert.equal(deliver.delivery.mode, 'default_storage')
  assert.deepEqual(
    readFileSync(join(root, '.metaontic-media', deliver.delivery.relativeFile)),
    mockVideo,
  )
  const kit = await execute('media_export', {
    confirmed: true,
    items: [{ platform: 'douyin', content: { kind: 'video', ...task } }],
  })
  const { unzipSync } = require('fflate')
  const bytes = readFileSync(
    join(root, '.metaontic-media', kit.delivery.relativeFile),
  )
  assert.equal(bytes.length, kit.delivery.size)
  assert.deepEqual(
    Buffer.from(unzipSync(bytes)['douyin/01-video.mp4']),
    mockVideo,
  )
  assert(!JSON.stringify(deliver).includes(root))
  assert(!JSON.stringify(deliver).includes(key))
}
function check(result) {
  assert.equal(result.success, true, JSON.stringify(result))
  const image = result.data.images[0]
  assert.match(image.assetId, /^[0-9a-f-]{36}$/)
  assert.match(image.versionId, /^[0-9a-f-]{36}$/)
  assert.equal('path' in image, false)
  assert.deepEqual(
    readFileSync(
      join(root, '.metaontic-media', 'images', image.versionId + '.png'),
    ),
    png,
  )
  assert(!JSON.stringify(result).includes(key))
  assert(!JSON.stringify(result).includes(root))
  const selection = {
    model: 'doubao-seedream-5-5-261028',
    modelName: 'Seedream 5.5',
    modelSource: 'system',
  }
  assert.deepEqual(result.data, {
    ...selection,
    images: [
      {
        ...selection,
        assetId: image.assetId,
        mediaType: 'image',
        id: image.versionId,
        versionId: image.versionId,
        parentVersionId: null,
        operation: 'generate',
        rootId: image.versionId,
        parentId: null,
        version: 1,
        createdAt: new Date(image.createdAt).toISOString(),
        ratio: '1:1',
        format: 'png',
        hasAlpha: true,
        localPath: 'images/' + image.versionId + '.png',
        type: 'image',
        filename: image.versionId + '.png',
        size: png.length,
        fileSize: png.length,
        bytes: png.length,
        width: 512,
        height: 512,
        mimeType: 'image/png',
      },
    ],
    modelSize: '512x512',
    outputSize: '512x512',
    aspectRatio: '1:1',
    requestedCount: 1,
    generatedCount: 1,
    count: 1,
    purpose: 'illustration',
  })
}
function checkCorrected(result) {
  assert.equal(result.success, true)
  const {
    images,
    original,
    modelSize,
    outputSize,
    warning,
    meetsRequirements,
  } = result.data
  assert.equal(images.length, 1)
  assert.equal(modelSize, '512x512')
  assert.equal(outputSize, '513x684')
  assert.notEqual(meetsRequirements, false)
  assert.equal(images[0].ratio, '3:4')
  assert.equal(images[0].model, 'doubao-seedream-5-5-261028')
  assert.match(warning, /本地等比补透明边/)
  assert.match(warning, /本地插值放大/)
  const file = (image) =>
    readFileSync(join(root, '.metaontic-media', image.localPath))
  assert.deepEqual(file(original), png)
  assert.notEqual(original.versionId, images[0].versionId)
  const bytes = file(images[0])
  assert.deepEqual([bytes.readUInt32BE(16), bytes.readUInt32BE(20)], [513, 684])
  assert.equal(bytes.length, images[0].bytes)
  assert(!JSON.stringify(result).includes(key))
  assert(!JSON.stringify(result).includes(root))
  return bytes
}
execFileSync('tar', [
  '-xzf',
  'releases/' + version + '/dsh/dsh-metaontic-media-' + version + '.tgz',
  '-C',
  root,
])
const dsh = await import(pathToFileURL(join(root, 'package/index.js')).href)
const tools = new Map()
const cleanup = []
const listeners = new Map()
await dsh.apply({
  attachments: {
    async saveImage({ data, mediaType, name }) {
      if (mediaType === 'image/jpeg') {
        assert.deepEqual(
          Buffer.from(data),
          readFileSync(join(root, '.metaontic-media', 'images', name + '.jpg')),
        )
        return { attachmentId: 'compressed' }
      }
      assert.deepEqual(
        Buffer.from(data),
        readFileSync(join(root, '.metaontic-media', 'images', name + '.png')),
      )
      assert.equal(mediaType, 'image/png')
      return { attachmentId: 'preview' }
    },
  },
  credentials: { resolve: async () => ({ value: key }) },
  effect: (fn) => cleanup.push(fn()),
  on(event, listener) {
    assert.equal(event, 'tools/pre-execute')
    assert(!listeners.has(event))
    listeners.set(event, listener)
    return () => listeners.delete(event)
  },
  webServer: { register: () => () => {} },
  tools: { register: (tool) => tools.set(tool.name, tool) },
})
const approval = listeners.get('tools/pre-execute')
assert.equal(typeof approval, 'function')
const allow = async () => ({ kind: 'allow' })
const withAgent = (toolName, input) => ({
  name: toolName,
  arguments: input,
  agent: {},
})
for (const [toolName, input] of [
  [name, args],
  ['image_edit', { ...args, images: [] }],
  ['image_task_submit', { stage: 'preview' }],
  ['image_task_submit', { stage: 'final' }],
]) {
  const decision = await approval(withAgent(toolName, input), allow)
  assert.equal(decision.kind, 'ask')
  assert(decision.displayReason.zh)
}
assert.deepEqual(
  await approval(withAgent(name, args), async () => ({
    kind: 'deny',
    reason: 'policy',
  })),
  { kind: 'deny', reason: 'policy' },
)
assert.deepEqual(
  await approval(withAgent('image_edit', { mode: 'compress' }), allow),
  { kind: 'allow' },
)
// 模拟宿主已接受弹窗；保留原有打包后的图像协议与附件断言。
async function executeApproved(input) {
  assert.equal((await approval(withAgent(name, input), allow)).kind, 'ask')
  return tools.get(name).execute(input)
}
await checkVideo(async (name, args) => {
  const tool = tools.get(name)
  assert(tool)
  if (name === 'video_task_submit')
    assert.equal((await approval(withAgent(name, args), allow)).kind, 'ask')
  const result = await tool.execute(args)
  assert.equal(result.success, true, JSON.stringify(result))
  return result.data
})
const corrected = await executeApproved(correctionArgs)
assert.equal(
  tools.get(name).output.render(correctionArgs, corrected)[1].attachment
    .attachmentId,
  'preview',
)
checkCorrected(corrected)
const composeArgs = ({ assetId, versionId }) => ({
  action: 'compose',
  layout: {
    base: { assetId, versionId },
    layers: [
      { kind: 'rect', x: 0, y: 0, width: 513, height: 684, color: '#185A44' },
    ],
    outputs: [{ width: 90, height: 120 }],
  },
})
const designed = await tools
  .get('image_design')
  .execute(composeArgs(corrected.data.images[0]))
assert.equal(designed.success, true)
assert.equal(designed.data.reports[0].palette[0].color, '#185A44')
assert.equal(
  designed.data.images[0].parentVersionId,
  corrected.data.images[0].versionId,
)
const generated = await executeApproved(args)
assert.equal(
  tools.get(name).output.render(args, generated)[1].attachment.attachmentId,
  'preview',
)
delete generated.data.attachment
check(generated)
for (const id of [
  'image_edit',
  'image_inspect',
  'asset_history',
  'asset_get',
  'asset_restore',
  'media_model_list',
  'media_preferences_get',
  'media_preferences_set',
])
  assert(tools.has(id))
const draft = {
  markdown: '# 民勤\n\n<!-- media:cover -->\n\n正文',
  images: [],
  failedSlots: ['cover'],
}
for (const tool of [
  'article_get',
  'article_history',
  'article_restore',
  'article_image_replace',
])
  assert(tools.has(tool))
const target = { assetId: generated.data.images[0].assetId }
assert.equal(
  (await tools.get('image_inspect').execute({ image: target })).data.image
    .version,
  1,
)
assert.equal(
  (await tools.get('image_edit').execute({ ...args, images: [target] })).data
    .images[0].parentId,
  generated.data.images[0].versionId,
)
const localArgs = {
  prompt: '只压缩到100KB以内',
  mode: 'compress',
  maxBytes: 100000,
}
const compressed = await tools
  .get('image_edit')
  .execute({ ...localArgs, images: [target] })
assert.equal(compressed.success, true)
assert.equal(compressed.data.attachment.attachmentId, 'compressed')
assert(compressed.data.images[0].bytes <= 100000)
assert.equal(
  readFileSync(
    join(root, '.metaontic-media', compressed.data.images[0].localPath),
  ).length,
  compressed.data.images[0].bytes,
)
const nativeDelivery = await tools.get('media_deliver').execute({
  kind: 'image',
  assetId: generated.data.images[0].assetId,
  versionId: generated.data.images[0].versionId,
})
assert.equal(nativeDelivery.success, true)
assert.equal(nativeDelivery.data.delivery.mode, 'native')
assert(nativeDelivery.data.attachment.attachmentId)
const dshArticleTool = tools.get('article_compose')
const dshArticle = await dshArticleTool.execute({
  markdown:
    '# 图文预览\n\n<!-- media:cover -->\n\n正文段落\n\n<!-- media:one -->\n\n结尾',
  images: [
    {
      slot: 'one',
      alt: '正文插图',
      assetId: compressed.data.images[0].assetId,
      versionId: compressed.data.images[0].versionId,
    },
    {
      slot: 'cover',
      alt: '封面',
      assetId: target.assetId,
      versionId: generated.data.images[0].versionId,
    },
  ],
})
assert.equal(dshArticle.success, true)
assert.deepEqual(dshArticle.data.articlePreviewSlots, ['cover', 'one'])
const dshBlocks = dshArticleTool.output.render({}, dshArticle).slice(1)
assert.deepEqual(
  dshBlocks.map((block) =>
    block.type === 'text' ? block.text : block.attachment.attachmentId,
  ),
  ['# 图文预览', 'preview', '正文段落', 'compressed', '结尾'],
)
const html = readFileSync(
  join(root, '.metaontic-media', dshArticle.data.standaloneHtmlPath),
  'utf8',
)
assert.equal(
  [...html.matchAll(/<img src="data:image\/(?:png|jpeg);base64,/g)].length,
  2,
)
assert(!html.includes('src="images/'))
for (const stop of cleanup.reverse()) stop()
const dir = join(root, 'connector')
mkdirSync(dir)
execFileSync('unzip', [
  '-q',
  'dist/workbuddy/connector-candidate/metaontic-ai/metaontic-ai-connector-' +
    version +
    '-candidate.zip',
  '-d',
  dir,
])
const mcpPackage = resolve(
  'releases/' + version + '/mcp/metaontic-media-mcp-' + version + '.tgz',
)
const client = new Client({ name: 'image-test', version })
const transport = new StdioClientTransport({
  command: 'npx',
  args: ['-y', '--offline', '--package=' + mcpPackage, 'metaontic-media-mcp'],
  cwd: dir,
  env: { ...env, NODE_OPTIONS: '--import=' + preload },
})
try {
  await client.connect(transport, { timeout: 5000 })
  const outside = await client.callTool({
    name: 'asset_get',
    arguments: target,
  })
  assert.equal(outside.structuredContent.error.code, 'IMAGE_INVALID')
  const connection = await client.callTool({
    name: 'media_connection_test',
    arguments: {},
  })
  assert.equal(connection.structuredContent.data.code, 'SUCCESS')
  const tool = (await client.listTools()).tools.find(
    (item) => item.name === name,
  )
  assert.deepEqual(tool.inputSchema, tools.get(name).parameters)
  for (const name of [
    'video_task_submit',
    'video_task_get',
    'video_deliver',
    'media_profile',
    'media_project',
    'media_plan',
    'media_export',
    'media_compare',
    'image_design',
  ])
    assert.deepEqual(
      (await client.listTools()).tools.find((t) => t.name === name).inputSchema,
      tools.get(name).parameters,
    )
  await checkVideo(async (name, args) => {
    const reply = await client.callTool({ name, arguments: args })
    assert.equal(
      reply.structuredContent.success,
      true,
      JSON.stringify(reply.structuredContent),
    )
    return reply.structuredContent.data
  })
  const correction = await client.callTool({ name, arguments: correctionArgs })
  assert.equal(correction.isError, false)
  const composed = await client.callTool({
    name: 'image_design',
    arguments: composeArgs(correction.structuredContent.data.images[0]),
  })
  assert.equal(composed.isError, false)
  assert.equal(composed.content[1].type, 'image')
  assert.deepEqual(
    composed.structuredContent.data.reports,
    designed.data.reports,
  )
  assert.deepEqual(
    Buffer.from(correction.content[1].data, 'base64'),
    checkCorrected(correction.structuredContent),
  )
  const reply = await client.callTool({ name, arguments: args })
  assert.deepEqual(JSON.parse(reply.content[0].text), reply.structuredContent)
  check(reply.structuredContent)
  const image = { assetId: reply.structuredContent.data.images[0].assetId }
  for (const id of [
    'image_edit',
    'image_inspect',
    'asset_history',
    'asset_get',
    'asset_restore',
    'media_model_list',
    'media_preferences_get',
    'media_preferences_set',
  ])
    assert.deepEqual(
      (await client.listTools()).tools.find((t) => t.name === id).inputSchema,
      tools.get(id).parameters,
    )
  const edited = await client.callTool({
    name: 'image_edit',
    arguments: { ...args, images: [image] },
  })
  assert.equal(
    edited.structuredContent.data.images[0].parentId,
    reply.structuredContent.data.images[0].versionId,
  )
  assert.equal(edited.content[1].type, 'image')
  const inspected = await client.callTool({
    name: 'image_inspect',
    arguments: { image },
  })
  assert.equal(inspected.structuredContent.data.history.length, 2)
  const local = await client.callTool({
    name: 'image_edit',
    arguments: { ...localArgs, images: [image] },
  })
  assert.equal(local.isError, false)
  const raw = Buffer.from(local.content[1].data, 'base64')
  assert(raw.length <= 100000)
  assert.deepEqual(
    raw,
    readFileSync(
      join(
        root,
        '.metaontic-media',
        local.structuredContent.data.images[0].localPath,
      ),
    ),
  )
  const conflict = await client.callTool({
    name: 'image_generate',
    arguments: { ...args, size: '1440×1440', aspectRatio: '16:9' },
  })
  assert.equal(conflict.structuredContent.error.code, 'IMAGE_SIZE_CONFLICT')
  for (const extra of [
    { width: 1 },
    { height: 40 },
    { width: 1440, height: 1440, aspectRatio: '16:9' },
    { width: 100, height: 100, size: '90x90' },
    { width: 0, height: 1 },
    { width: 4097, height: 1 },
    { resolution: '2K', quality: 'preview' },
    { aspectRatio: '5:4' },
    { resolution: '4K' },
    ...[0, -1, 1.5, 2, 5].map((count) => ({ count })),
  ]) {
    const rejected = await client.callTool({
      name,
      arguments: { prompt: '拒绝', ...extra },
    })
    assert.equal(
      rejected.structuredContent.error.code,
      'INVALID_ARGUMENT',
      JSON.stringify(extra),
    )
  }
  for (const images of [
    undefined,
    [],
    [{}],
    [{ ...image, localPath: 'a.png' }],
    [{ ...image, url: 'https://example.org/p.png' }],
  ]) {
    const rejected = await client.callTool({
      name: 'image_edit',
      arguments: { prompt: '拒绝', images },
    })
    assert.equal(rejected.structuredContent.error.code, 'INVALID_ARGUMENT')
  }
  for (const options of [
    {},
    { aspectRatio: '16:9' },
    { aspectRatio: '9:16', resolution: '1K' },
    { aspectRatio: '16:9', resolution: '2K' },
    { width: 1440, height: 1440, resolution: 'auto', aspectRatio: 'auto' },
  ]) {
    const reply = await client.callTool({
      name,
      arguments: { prompt: '测试', ...options },
    })
    assert.equal(reply.isError, false)
    const { images, requestedCount, generatedCount } =
      reply.structuredContent.data
    assert.equal(requestedCount, 1)
    assert.equal(generatedCount, images.length)
    const bytes = readFileSync(
      join(root, '.metaontic-media', images[0].localPath),
    )
    assert.equal(bytes.length, images[0].fileSize)
    const [w, h] = (
      options.aspectRatio === 'auto' || !options.aspectRatio
        ? '1:1'
        : options.aspectRatio
    )
      .split(':')
      .map(Number)
    const factor = Math.ceil(Math.max(512 / w, 512 / h))
    assert.equal(bytes.readUInt32BE(16), options.width ?? w * factor)
    assert.equal(bytes.readUInt32BE(20), options.height ?? h * factor)
    if (options.resolution === '1K' || options.resolution === '2K') {
      assert.equal(reply.structuredContent.data.meetsRequirements, false)
      assert.match(reply.structuredContent.data.warning, /原始像素低于/)
    }
  }
  const previous = edited.structuredContent.data.images[0]
  assert.equal(previous.mediaType, 'image')
  const continued = await client.callTool({
    name: 'image_edit',
    arguments: {
      prompt: '保留主体',
      images: [{ assetId: previous.assetId, versionId: previous.versionId }],
      aspectRatio: 'auto',
    },
  })
  assert.equal(
    continued.structuredContent.data.images[0].parentId,
    previous.versionId,
  )
  assert.equal(continued.structuredContent.data.images[0].ratio, previous.ratio)
  assert.equal(reply.content.filter((item) => item.type === 'image').length, 1)
  assert.deepEqual(
    Buffer.from(
      reply.content.find((item) => item.type === 'image').data,
      'base64',
    ),
    png,
  )

  const call = async (c, n, args) => {
    const r = await c.callTool({ name: n, arguments: args })
    assert.equal(r.isError, false, JSON.stringify(r.structuredContent))
    return r.structuredContent.data
  }
  const before = await call(client, 'asset_history', image)
  const base = { ...image, versionId: before.versions[0].versionId }
  await call(client, 'asset_restore', base)
  const first = await call(client, 'article_compose', draft)
  const next = await call(client, 'article_image_replace', {
    articleId: first.articleId,
    slot: 'cover',
    ...base,
  })
  assert.equal(next.parentVersionId, first.articleId)
  const articleReply = await client.callTool({
    name: 'article_get',
    arguments: { articleId: next.articleId },
  })
  assert.equal(articleReply.isError, false)
  const articleResult = articleReply.structuredContent.data
  assert.deepEqual(articleResult.articlePreviewSlots, ['cover'])
  assert.deepEqual(
    articleReply.content
      .slice(1)
      .map((block) => (block.type === 'text' ? block.text : block.type)),
    ['# 民勤', 'image', '正文'],
  )
  const standalone = readFileSync(
    join(root, '.metaontic-media', articleResult.standaloneHtmlPath),
    'utf8',
  )
  const embedded = /<img src="data:image\/png;base64,([^"]+)"/.exec(standalone)
  assert(embedded)
  assert(Buffer.from(embedded[1], 'base64').equals(png))
  assert(!standalone.includes('src="images/'))
  assert(!JSON.stringify(articleResult).includes('data:image'))
  const imageDelivery = await call(client, 'media_deliver', {
    kind: 'image',
    ...base,
  })
  assert.equal(imageDelivery.delivery.mode, 'default_storage')
  assert.deepEqual(
    readFileSync(
      join(root, '.metaontic-media', imageDelivery.delivery.relativeFile),
    ),
    png,
  )
  assert.deepEqual(
    (await call(client, 'media_deliver', { kind: 'image', ...base })).delivery,
    imageDelivery.delivery,
  )
  const articleDelivery = await call(client, 'media_deliver', {
    kind: 'article',
    assetId: articleResult.assetId,
    versionId: articleResult.versionId,
  })
  assert.equal(articleDelivery.delivery.mode, 'default_storage')
  assert.equal(
    readFileSync(
      join(root, '.metaontic-media', articleDelivery.delivery.relativeFile),
      'utf8',
    ),
    standalone,
  )
  const peers = [1, 2].map((i) => new Client({ name: 'peer' + i, version }))
  try {
    await Promise.all(
      peers.map((c, i) =>
        c.connect(
          new StdioClientTransport({
            command: 'npx',
            args: [
              '-y',
              '--offline',
              '--package=' + mcpPackage,
              'metaontic-media-mcp',
            ],
            cwd: root,
            env: { ...env, npm_config_cache: join(root, 'cache' + i) },
          }),
        ),
      ),
    )
    for (const c of peers)
      assert.equal(
        (await call(c, 'asset_get', image)).images[0].versionId,
        base.versionId,
      )
    const anchor = { articleId: first.articleId }
    assert.equal(
      (await call(peers[0], 'article_get', anchor)).articleId,
      next.articleId,
    )
    assert.equal(
      (await call(peers[1], 'article_history', anchor)).versions.length,
      2,
    )
    await call(peers[1], 'article_restore', {
      ...anchor,
      versionId: first.articleId,
    })
    assert.equal(
      (await call(client, 'article_get', anchor)).articleId,
      first.articleId,
    )
    await call(client, 'media_history_favorite', {
      assetId: image.assetId,
      favorite: true,
      label: '民勤蜜瓜',
    })
    const saved = await call(peers[0], 'media_history_search', {
      favorite: true,
      query: '民勤蜜瓜',
    })
    assert.equal(saved.total, 1)
    assert.deepEqual(saved.items[0].editSource, base)
    assert.equal(
      (await call(peers[1], 'media_history_list', { type: 'article' })).total,
      1,
    )
    const branches = await Promise.all(
      peers.map((c) => call(c, 'image_edit', { ...localArgs, images: [base] })),
    )
    assert.deepEqual(
      branches.map((b) => b.images[0].version).sort((a, b) => a - b),
      [before.versions.length + 1, before.versions.length + 2],
    )
    const after = await call(client, 'asset_history', image)
    assert.equal(after.versions.length, before.versions.length + 2)
    assert(
      after.versions
        .slice(-2)
        .every((v) => v.parentVersionId === base.versionId),
    )
  } finally {
    await Promise.all(peers.map((c) => c.close()))
  }
  // Published MCP candidate can collect the same task across separate calls.
  const request = {
    stage: 'preview',
    requestId: crypto.randomUUID(),
    input: { prompt: '异步取件' },
  }
  const task = await call(client, 'image_task_submit', request)
  assert.equal(task.taskId, request.requestId)
  assert.equal(
    (await call(client, 'image_task_submit', request)).taskId,
    task.taskId,
  )
  assert.equal(task.status, 'running')
  assert.equal(
    (await call(client, 'image_task_get', { taskId: task.taskId })).status,
    'running',
  )
  const done = await client.callTool({
    name: 'image_task_get',
    arguments: { taskId: task.taskId },
  })
  assert.equal(done.isError, false)
  assert.equal(done.structuredContent.data.status, 'succeeded')
  assert.equal(done.structuredContent.data.outputSize, '768x768')
  assert.equal(done.content.filter((x) => x.type === 'image').length, 1)
  assert.deepEqual(JSON.parse(done.content[0].text), done.structuredContent)
  const imageBlock = done.content.find((x) => x.type === 'image')
  assert(imageBlock)
  assert.equal(imageBlock.mimeType, 'image/png')
  const imageBytes = Buffer.from(imageBlock.data, 'base64')
  assert.equal(imageBytes.subarray(0, 8).toString('hex'), '89504e470d0a1a0a')
  assert.equal(imageBytes.readUInt32BE(16), 768)
  assert.equal(imageBytes.readUInt32BE(20), 768)
  const preview = done.structuredContent.data.images[0]
  assert(
    imageBytes.equals(
      readFileSync(join(root, '.metaontic-media', preview.localPath)),
    ),
  )
  assert(!JSON.stringify(done.structuredContent).includes('data:image'))
  const repeated = await client.callTool({
    name: 'image_task_get',
    arguments: { taskId: task.taskId },
  })
  assert.equal(repeated.isError, false)
  assert.equal(
    repeated.structuredContent.data.images[0].versionId,
    preview.versionId,
  )
  const repeatedBlock = repeated.content.find((x) => x.type === 'image')
  assert(repeatedBlock)
  assert(Buffer.from(repeatedBlock.data, 'base64').equals(imageBytes))
  assert(!JSON.stringify(repeated.structuredContent).includes('data:image'))
  assert(!JSON.stringify(done.structuredContent).includes('test-task-10'))
  // 模拟素材已保存、结果日志尚未提交时退出，使用独立 npm MCP 进程恢复。
  const storageRoot = join(root, '.metaontic-media')
  const files = readdirSync(join(storageRoot, 'images')).sort()
  rmSync(join(storageRoot, 'image-tasks', task.taskId, 'result.json'))
  const recovery = new Client({ name: 'image-recovery', version })
  try {
    await recovery.connect(
      new StdioClientTransport({
        command: 'npx',
        args: [
          '-y',
          '--offline',
          '--package=' + mcpPackage,
          'metaontic-media-mcp',
        ],
        cwd: dir,
        env: { ...env, NODE_OPTIONS: '--import=' + preload },
      }),
      { timeout: 5000 },
    )
    const recovered = await recovery.callTool({
      name: 'image_task_get',
      arguments: { taskId: task.taskId },
    })
    assert.equal(recovered.isError, false)
    assert.equal(recovered.structuredContent.data.phase, 'saved')
    assert.equal(
      recovered.structuredContent.data.images[0].versionId,
      preview.versionId,
    )
    assert(
      Buffer.from(
        recovered.content.find((x) => x.type === 'image').data,
        'base64',
      ).equals(imageBytes),
    )
    assert.deepEqual(readdirSync(join(storageRoot, 'images')).sort(), files)
    assert.equal(
      (await call(recovery, 'asset_history', { assetId: preview.assetId }))
        .versions.length,
      1,
    )
  } finally {
    await recovery.close()
  }
} finally {
  await client.close()
}
