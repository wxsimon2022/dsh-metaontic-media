import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { readFileSync, mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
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
const args = { prompt: '民勤蜜瓜', purpose: 'illustration', aspectRatio: '3:4' }
const key = process.env.METAONTIC_API_KEY
assert(root && key && process.env.HOME === root)
const env = { HOME: root, USERPROFILE: root, METAONTIC_API_KEY: key }
const png = readFileSync('apps/workbuddy/experts/copywriter/assets/expert.png')
function check(result) {
  assert.equal(result.success, true, JSON.stringify(result))
  const image = result.data.images[0]
  assert.match(image.assetId, /^[0-9a-f-]{36}$/)
  assert.equal('path' in image, false)
  assert.deepEqual(
    readFileSync(
      join(root, '.metaontic-media', 'images', image.assetId + '.png'),
    ),
    png,
  )
  assert(!JSON.stringify(result).includes(key))
  assert.deepEqual(result.data, {
    images: [
      {
        assetId: image.assetId,
        bytes: png.length,
        width: 512,
        height: 512,
        mimeType: 'image/png',
      },
    ],
    aspectRatio: '3:4',
    count: 1,
    purpose: 'illustration',
  })
}
execFileSync('tar', [
  '-xzf',
  'releases/dsh/dsh-metaontic-media-' + version + '.tgz',
  '-C',
  root,
])
const dsh = await import(pathToFileURL(join(root, 'package/index.js')).href)
const tools = new Map()
const cleanup = []
await dsh.apply({
  credentials: { resolve: async () => ({ value: key }) },
  effect: (fn) => cleanup.push(fn()),
  webServer: { register: () => () => {} },
  tools: { register: (tool) => tools.set(tool.name, tool) },
})
check(await tools.get(name).execute(args))
for (const stop of cleanup.reverse()) stop()
for (const prefix of [
  'metaontic-creator',
  'metaontic-media',
  'metaontic-media-skill',
  'metaontic-media-connector',
]) {
  const dir = join(root, prefix)
  mkdirSync(dir)
  execFileSync('unzip', [
    '-q',
    (prefix.endsWith('connector')
      ? 'releases/workbuddy/connectors/'
      : prefix === 'metaontic-media'
        ? 'releases/skillhub/'
        : prefix === 'metaontic-creator'
          ? 'releases/workbuddy/experts/'
          : 'releases/workbuddy/') +
      (prefix === 'metaontic-creator' ? 'metaontic-media' : prefix) +
      '-' +
      version +
      '.zip',
    '-d',
    dir,
  ])
  if (prefix.endsWith('connector')) {
    const mcpPackage = resolve(
      'releases/mcp/metaontic-media-mcp-' + version + '.tgz',
    )
    const client = new Client({ name: 'image-test', version })
    const transport = new StdioClientTransport({
      command: 'npx',
      args: [
        '-y',
        '--offline',
        '--package=' + mcpPackage,
        'metaontic-media-mcp',
      ],
      cwd: dir,
      env: { ...env, NODE_OPTIONS: '--import=' + preload },
    })
    try {
      await client.connect(transport, { timeout: 5000 })
      const connection = await client.callTool({
        name: 'media_connection_test',
        arguments: {},
      })
      assert.equal(connection.structuredContent.data.code, 'SUCCESS')
      const tool = (await client.listTools()).tools.find((t) => t.name === name)
      assert.deepEqual(tool.inputSchema, tools.get(name).parameters)
      const reply = await client.callTool({ name, arguments: args })
      assert.deepEqual(
        JSON.parse(reply.content[0].text),
        reply.structuredContent,
      )
      check(reply.structuredContent)
      assert.equal(
        reply.content.filter((item) => item.type === 'image').length,
        1,
      )
      assert.deepEqual(
        Buffer.from(
          reply.content.find((item) => item.type === 'image').data,
          'base64',
        ),
        png,
      )

      const markdown = `# 民勤蜜瓜：沙漠绿洲的甜\n\n<!-- media:cover -->\n\n民勤的风从沙梁上吹过，也吹进一片片绿意里。\n\n## 一、在风沙之间生长\n\n清晨，瓜农沿着田埂巡看藤蔓，等待果实成熟。\n\n<!-- media:illustration-01 -->\n\n## 二、水从田间流过\n\n节水灌溉把水送到根部，田间管理跟着天气变化。\n\n<!-- media:illustration-02 -->\n\n## 三、把成熟带回家\n\n采收时，瓜农确认成熟度后再装筐。\n\n<!-- media:illustration-03 -->\n\n一口清甜，背后是一季的照料。`
      const slots = [
        'cover',
        'illustration-01',
        'illustration-02',
        'illustration-03',
      ]
      const generated = [reply.structuredContent.data.images[0]]
      for (const slot of slots.slice(1)) {
        const next = await client.callTool({
          name,
          arguments: { ...args, prompt: '民勤蜜瓜 ' + slot },
        })
        assert.equal(next.isError, false, next.content[0].text)
        generated.push(next.structuredContent.data.images[0])
      }
      const composed = await client.callTool({
        name: 'article_compose',
        arguments: {
          markdown,
          images: slots.map((slot, index) => ({
            slot,
            assetId: generated[index].assetId,
            alt: slot === 'cover' ? '民勤蜜瓜文章封面' : '民勤蜜瓜田间纪实',
          })),
        },
      })
      assert.equal(composed.isError, false, composed.content[0].text)
      const article = composed.structuredContent.data
      assert.equal(
        (article.markdown.match(/!\[[^\]]+\]\(images\//g) || []).length,
        4,
      )
      assert(!article.markdown.includes('<!-- media:'))
      assert(!article.markdown.includes(root))
      assert.equal(
        composed.content.filter((item) => item.type === 'image').length,
        4,
      )
      assert(!JSON.stringify(composed.structuredContent).includes(root))
      assert.deepEqual(
        readFileSync(join(root, '.metaontic-media', article.articlePath)),
        Buffer.from(article.markdown),
      )
      const html = readFileSync(
        join(root, '.metaontic-media', article.htmlPath),
        'utf8',
      )
      assert.equal((html.match(/<figure><img src="images\//g) || []).length, 4)
      for (const image of article.images)
        assert.deepEqual(
          readFileSync(
            join(
              root,
              '.metaontic-media',
              'articles',
              article.articleId,
              'images',
              image.relativePath,
            ),
          ),
          png,
        )
    } finally {
      await client.close()
    }
  } else {
    const cli = (input, secret) =>
      spawnSync(
        process.execPath,
        ['--import', preload, 'scripts/image-generate.mjs'],
        {
          input,
          encoding: 'utf8',
          cwd:
            prefix === 'metaontic-creator'
              ? join(dir, 'skills/metaontic-media')
              : dir,
          env: { ...env, METAONTIC_API_KEY: secret },
          timeout: 5000,
        },
      )
    const good = cli(JSON.stringify(args), key)
    assert.equal(good.status, 0, good.stdout + good.stderr)
    assert.equal(good.stderr, '')
    check(JSON.parse(good.stdout))
    for (const [input, code] of [
      ['{', 'INVALID_ARGUMENT'],
      [JSON.stringify(args), 'CONFIG_MISSING'],
    ]) {
      const failure = cli(input, '')
      assert.equal(failure.status, 1)
      assert.equal(JSON.parse(failure.stdout).error.code, code)
    }
  }
}
