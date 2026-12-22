import { readFile } from 'node:fs/promises'
import { test, expect } from 'vitest'
import { composeArticle } from '@metaontic/media-core'
import type {
  GeneratedImage,
  StorageProvider,
} from '@metaontic/media-contracts'

const png = new Uint8Array(
  await readFile('apps/workbuddy/experts/copywriter/assets/expert.png'),
)

function memoryStorage(seed: Record<string, Uint8Array> = {}) {
  const files = new Map(Object.entries(seed))
  const storage: StorageProvider = {
    async read(path) {
      return files.get(path)
    },
    async write(path, bytes) {
      if (files.has(path)) throw Error('file exists')
      files.set(path, bytes)
    },
    async exists(path) {
      return files.has(path)
    },
    async remove(path) {
      files.delete(path)
    },
  }
  return { storage, files }
}

function generated(assetId: string, path: string): GeneratedImage {
  return {
    assetId,
    path,
    mimeType: 'image/png',
    width: 512,
    height: 512,
    bytes: png.length,
  }
}

const images = [
  { slot: 'cover', assetId: 'cover', alt: '民勤蜜瓜绿洲封面' },
  { slot: 'illustration-01', assetId: 'one', alt: '田间蜜瓜' },
  { slot: 'illustration-02', assetId: 'two', alt: '沙漠灌溉' },
  { slot: 'illustration-03', assetId: 'three', alt: '采收蜜瓜' },
]

const markdown = `# 民勤蜜瓜：沙漠绿洲的甜

<!-- media:cover -->

民勤的风从沙梁上吹过，也吹进一片片绿意里。这里的人把日子种进土地，等一季蜜瓜慢慢成熟。

## 一、在风沙之间生长

清晨，瓜农沿着田埂巡看藤蔓。瓜叶下的果实贴着沙土，日照和昼夜温差让甜味一点点积累。

<!-- media:illustration-01 -->

## 二、水从田间流过

节水灌溉把水送到根部。每一垄瓜田都要看土、看苗、看天气，忙碌里藏着朴素的经验。

<!-- media:illustration-02 -->

## 三、把成熟带回家

采收时，瓜农轻轻托起果实，确认成熟度后再装筐。蜜瓜从田里出发，带着民勤人的认真与期待。

<!-- media:illustration-03 -->

一口清甜，背后是土地、阳光和一季的照料。民勤蜜瓜的故事，也在每年新的生长里继续。`

test('按文章标记顺序组装封面及三张正文图，来源完成顺序不影响位置', async () => {
  const source = {
    cover: generated('cover', 'images/民勤瓜田 cover.png'),
    one: generated('one', 'images/民勤瓜田 one.png'),
    two: generated('two', 'images/民勤瓜田 two.png'),
    three: generated('three', 'images/民勤瓜田 three.png'),
  }
  const { storage, files } = memoryStorage(
    Object.fromEntries(Object.values(source).map((image) => [image.path, png])),
  )
  const result = await composeArticle(
    { markdown, images: [images[2]!, images[0]!, images[3]!, images[1]!] },
    storage,
    (assetId) => source[assetId as keyof typeof source],
  )

  expect(result.markdown.match(/!\[[^\]]+\]\(images\//g)).toHaveLength(4)
  expect(result.markdown).not.toContain('<!-- media:')
  expect(result.markdown.indexOf('cover.png')).toBeLessThan(
    result.markdown.indexOf('民勤的风'),
  )
  expect(result.markdown.indexOf('田间蜜瓜')).toBeLessThan(
    result.markdown.indexOf('## 二、'),
  )
  expect(result.markdown.indexOf('沙漠灌溉')).toBeLessThan(
    result.markdown.indexOf('## 三、'),
  )
  expect(result.images.map((image) => image.relativePath)).toEqual([
    'cover.png',
    'illustration-01.png',
    'illustration-02.png',
    'illustration-03.png',
  ])
  expect(files.get(result.articlePath)).toEqual(
    new TextEncoder().encode(result.markdown),
  )
  const html = new TextDecoder().decode(files.get(result.htmlPath))
  expect([
    ...html.matchAll(/<figure><img src="(images\/[^\"]+)/g),
  ]).toHaveLength(4)
  expect(result.standaloneHtmlQuality).toBe('original')
  expect(result.standaloneHtmlPath).toMatch(/article-preview\.html$/)
  const standalone = new TextDecoder().decode(
    files.get(result.standaloneHtmlPath!)!,
  )
  const embedded = [
    ...standalone.matchAll(/<img src="data:image\/png;base64,([^"]+)"/g),
  ]
  expect(embedded).toHaveLength(4)
  expect(standalone).not.toContain('src="images/')
  expect(standalone.indexOf(embedded[0]![0])).toBeLessThan(
    standalone.indexOf('民勤的风'),
  )
  expect(standalone.indexOf('田间蜜瓜')).toBeLessThan(
    standalone.indexOf('二、水从田间流过'),
  )
  for (const match of embedded)
    expect(Buffer.from(match[1]!, 'base64').equals(Buffer.from(png))).toBe(true)
  for (const image of result.images) {
    expect(files.has(image.path)).toBe(true)
    // 字节级比较仍核验完整内容，不对大 Uint8Array 逐属性深比较。
    expect(
      Buffer.compare(Buffer.from(files.get(image.path)!), Buffer.from(png)),
    ).toBe(0)
  }
})

test('独立 HTML 写入失败仍交付原图文文件，不伪造预览路径', async () => {
  const source = generated('cover', 'images/source.png')
  const { storage, files } = memoryStorage({ [source.path]: png })
  const write = storage.write
  storage.write = async (path, bytes) => {
    if (path.endsWith('article-preview.html')) throw Error('no space')
    return write(path, bytes)
  }
  const result = await composeArticle(
    {
      markdown: '# 标题\r\n\r\n<!-- media:cover -->\r\n\r\n正文',
      images: [images[0]!],
    },
    storage,
    () => source,
  )
  expect(result.markdown).toContain('![民勤蜜瓜绿洲封面](images/cover.png)')
  expect(result.markdown).not.toContain('<!-- media:')
  expect(result.standaloneHtmlPath).toBeUndefined()
  expect(result.warning).toContain('独立 HTML 无法生成')
  expect(files.has(result.htmlPath)).toBe(true)
  expect(files.has(result.images[0]!.path)).toBe(true)
})
test('纯文字文章保存并渲染，不要求生成图片', async () => {
  const { storage, files } = memoryStorage()
  const result = await composeArticle(
    { markdown: '# 标题\n\n正文。', images: [] },
    storage,
    () => undefined,
  )
  expect(result.images).toEqual([])
  expect(files.has(result.articlePath)).toBe(true)
  expect(new TextDecoder().decode(files.get(result.htmlPath))).toContain(
    '<h1>标题</h1>',
  )
})

test('部分配图失败时清除失败标记，保留成功图片和完整正文', async () => {
  const successful = generated('cover', 'images/cover.png')
  const { storage, files } = memoryStorage({ [successful.path]: png })
  const result = await composeArticle(
    {
      markdown,
      images: [images[0]!],
      failedSlots: ['illustration-01', 'illustration-02', 'illustration-03'],
    },
    storage,
    () => successful,
  )
  expect(result.failedSlots).toEqual([
    'illustration-01',
    'illustration-02',
    'illustration-03',
  ])
  expect(result.markdown).toContain('![')
  expect((result.markdown.match(/!\[/g) ?? []).length).toBe(1)
  expect(result.markdown).toContain('## 三、把成熟带回家')
  expect(result.markdown).not.toContain('<!-- media:')
  expect(files.has(result.images[0]!.path)).toBe(true)
})

test('全部图片失败时仍输出纯文字文章且不保留占位符', async () => {
  const { storage } = memoryStorage()
  const result = await composeArticle(
    {
      markdown,
      images: [],
      failedSlots: images.map((image) => image.slot),
    },
    storage,
    () => undefined,
  )
  expect(result.images).toEqual([])
  expect(result.failedSlots).toHaveLength(4)
  expect(result.markdown).toContain('## 二、水从田间流过')
  expect(result.markdown).not.toContain('<!-- media:')
  expect(result.markdown).not.toContain('![')
})

test('拒绝把同一素材重复绑定到多个文章插槽', async () => {
  const { storage } = memoryStorage()
  await expect(
    composeArticle(
      {
        markdown,
        images: [images[0]!, { ...images[1]!, assetId: images[0]!.assetId }],
        failedSlots: ['illustration-02', 'illustration-03'],
      },
      storage,
      () => undefined,
    ),
  ).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' })
})

test('重排单张图片或润色文章时复用其余素材，整体移动仍保留引用', async () => {
  const source = Object.fromEntries(
    images.map((image, index) => {
      const value = generated(image.assetId, `images/source ${index}.png`)
      return [image.assetId, value]
    }),
  )
  source.replacement = generated('replacement', 'images/new replacement.png')
  const { storage, files } = memoryStorage(
    Object.fromEntries(Object.values(source).map((image) => [image.path, png])),
  )
  const resolve = (assetId: string) => source[assetId as keyof typeof source]
  const first = await composeArticle({ markdown, images }, storage, resolve)
  const changed = markdown.replace('瓜农轻轻托起果实', '瓜农仔细检查成熟度')
  const replaced = await composeArticle(
    {
      markdown: changed,
      images: images.map((image) =>
        image.slot === 'illustration-02'
          ? { ...image, assetId: 'replacement' }
          : image,
      ),
    },
    storage,
    resolve,
  )
  expect(first.images.map((image) => image.assetId)).toEqual([
    'cover',
    'one',
    'two',
    'three',
  ])
  expect(replaced.markdown).toContain('瓜农仔细检查成熟度')
  expect(replaced.markdown).not.toContain('<!-- media:')
  expect(replaced.images.map((image) => image.assetId)).toEqual([
    'cover',
    'one',
    'replacement',
    'three',
  ])
  const movedArticle = `moved/${replaced.articlePath.split('/').at(-1)}`
  await storage.write(movedArticle, files.get(replaced.articlePath)!)
  expect(await storage.exists(movedArticle)).toBe(true)
  for (const image of replaced.images) {
    const movedImage = `moved/images/${image.relativePath}`
    await storage.write(movedImage, files.get(image.path)!)
    expect(await storage.exists(movedImage)).toBe(true)
  }
  expect(new TextDecoder().decode(await storage.read(movedArticle))).toContain(
    '(images/cover.png)',
  )
})

test.each([
  ['missing image file', 'missing', 'IMAGE_INVALID'],
  ['repeated slot', 'repeat', 'INVALID_ARGUMENT'],
  ['unresolved marker', 'unresolved', 'INVALID_ARGUMENT'],
] as const)(
  'rejects %s without leaving partial output',
  async (_name, mode, code) => {
    const source = generated('cover', 'images/missing.png')
    const { storage, files } = memoryStorage()
    const input =
      mode === 'repeat'
        ? {
            markdown:
              '# 标题\n\n<!-- media:cover -->\n\n正文\n\n<!-- media:cover -->',
            images: [images[0]!],
          }
        : mode === 'unresolved'
          ? {
              markdown:
                '# 标题\n\n<!-- media:cover -->\n\n正文\n\n<!-- media:other -->',
              images: [images[0]!],
            }
          : {
              markdown: '# 标题\n\n<!-- media:cover -->\n\n正文',
              images: [images[0]!],
            }
    await expect(
      composeArticle(input, storage, () => source),
    ).rejects.toMatchObject({ code })
    expect(files.size).toBe(0)
  },
)
