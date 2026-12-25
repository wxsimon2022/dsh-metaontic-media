import { test, expect, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import {
  ImageService,
  resolveParameters,
  sceneRatios,
} from '@metaontic/media-core'
import { memoryStorage } from '../apps/dsh/src/adapters/storage-adapter'
import { resizeTarget } from '../packages/core/src/image/parameters'
import type {
  ImageClient,
  ImageGenerateInput,
} from '@metaontic/media-contracts'

const png = readFileSync('tests/fixtures/sample-image.png')
function fixture() {
  const generate = vi.fn<ImageClient['generate']>(async () => png)
  const storage = memoryStorage()
  return { service: new ImageService({ generate }, storage), storage, generate }
}
// 这里显式给出宿主理解后的参数，测试确定性映射，不模拟自然语言判断。
test.each([
  ['帮我生成一张民勤沙漠照片', 'landscape', '16:9', '1424x800'],
  ['帮我做一个微信头像', 'avatar', '1:1', '1024x1024'],
  ['帮我生成一张小红书封面', 'xiaohongshu_cover', '3:4', '864x1152'],
  ['微信公众号封面', 'wechat_cover', '2.35:1', '1424x800'],
  ['未指定用途', 'general', '1:1', '1024x1024'],
  ['原协议封面', 'cover', '16:9', '1424x800'],
] as const)('场景映射 %s', (prompt, purpose, aspectRatio, modelSize) => {
  expect(resolveParameters({ prompt, purpose })).toMatchObject({
    aspectRatio,
    modelSize,
  })
})
test('场景、底图、显式比例、尺寸冲突及费用边界', async () => {
  const { service, generate } = fixture()
  const input: ImageGenerateInput = { prompt: '人像', purpose: 'portrait' }
  expect(Object.keys(sceneRatios)).toHaveLength(16)
  expect(
    resolveParameters(input, { width: 400, height: 300 }).aspectRatio,
  ).toBe('4:3')
  expect(
    resolveParameters(
      { ...input, aspectRatio: '9:16' },
      { width: 400, height: 300 },
    ).aspectRatio,
  ).toBe('9:16')
  expect(resolveParameters({ ...input, size: '宽1920高1080' }).modelSize).toBe(
    '1424x800',
  )
  for (const size of ['1440×1440', '1440x1440', '1920*1080', '宽1920高1080'])
    await expect(
      service.generate({ ...input, size, aspectRatio: '3:4' }),
    ).rejects.toMatchObject({ code: 'IMAGE_SIZE_CONFLICT' })
  await expect(
    service.generate({ ...input, aspectRatio: '16:9', size: '1440×1440' }),
  ).rejects.toMatchObject({ code: 'IMAGE_SIZE_CONFLICT' })
  await expect(
    service.generate({ ...input, size: '4097x1080' }),
  ).rejects.toMatchObject({ code: 'IMAGE_SIZE_LIMIT' })
  expect(generate).not.toHaveBeenCalled()
})
test('已授权的三张 9:16 真实摄影按三个独立任务执行，第二张本地改横屏', async () => {
  const { service, generate, storage } = fixture()
  const shots = []
  for (const subject of ['沙丘', '绿洲', '驼队']) {
    const result = await service.generate({
      prompt: subject + '真实摄影',
      aspectRatio: '9:16',
      count: 1,
    })
    shots.push(result.images[0])
  }
  expect(generate.mock.calls.map(([r]) => [r.count, r.size])).toEqual(
    Array(3).fill([1, '800x1424']),
  )
  const result = await service.edit({
    mode: 'resize',
    prompt: '第二张横版',
    images: [{ assetId: shots[1].id }],
    aspectRatio: '16:9',
  })
  expect(result.images[0]).toMatchObject({
    parentId: shots[1].id,
    ratio: '16:9',
  })
  expect(await storage.exists(shots[0].path)).toBe(true)
  expect(generate).toHaveBeenCalledTimes(3)
})
test('音乐封面 1440×1440 读盘验证，原始分辨率单独记录', async () => {
  const { service, storage } = fixture()
  const result = await service.generate({
    prompt: '音乐封面',
    purpose: 'album_cover',
    size: '1440×1440',
  })
  const file = Buffer.from((await storage.read(result.images[0].path))!)
  expect([file.readUInt32BE(16), file.readUInt32BE(20)]).toEqual([1440, 1440])
  expect(result).toMatchObject({
    modelSize: '512x512',
    images: [
      {
        parameters: {
          providerSize: '1024x1024',
          modelSize: '512x512',
          outputSize: '1440x1440',
        },
      },
    ],
    outputSize: '1440x1440',
  })
})
test('衣服改黑色沿用实际非标准底图比例，编辑引用对应原图', async () => {
  const { service, generate } = fixture()
  const previous = (await service.generate({ prompt: '人物', size: '600x400' }))
    .images[0]
  const result = await service.edit({
    prompt: '仅把衣服改成黑色，其他不变',
    images: [{ assetId: previous.id }],
    purpose: 'avatar',
  })
  expect(generate.mock.lastCall?.[0].references?.[0].data.length).toBe(
    previous.bytes,
  )
  expect(generate.mock.lastCall?.[0].size).toBe('1248x832')
  expect(result.images[0].ratio).toBe('3:2')
  expect(result.original?.parentId).toBe(previous.id)
})
test('只压缩到100KB，真实文件大小达标，无凭证、无上传，无法满足时明确失败', async () => {
  const storage = { ...memoryStorage(), importImage: async () => png }
  const service = new ImageService(undefined, storage)
  const { image } = await service.inspect({ localPath: '封面.png' })
  const input = {
    prompt: '只压缩到100KB',
    images: [{ assetId: image.id }],
    maxBytes: 100000,
    mode: 'compress' as const,
  }
  const result = await service.edit(input)
  const file = (await storage.read(result.images[0].path))!
  expect(file.length).toBeLessThanOrEqual(100000)
  expect(file.length).toBe(result.images[0].bytes)
  expect(result.images[0]).toMatchObject({
    width: 512,
    height: 512,
    mimeType: 'image/jpeg',
  })
  expect((await storage.read(image.path))!.length).toBe(png.length)
  await expect(service.edit({ ...input, maxBytes: 10 })).rejects.toMatchObject({
    code: 'IMAGE_BYTE_LIMIT',
  })
})
test('静态规则覆盖提示词不出图、文章三图、摄影风格及问询边界', () => {
  const rules = readFileSync('packages/prompts/image/parameters.md', 'utf8')
  for (const text of [
    '不调用图片工具',
    '自然摄影',
    '主体',
    '3:4',
    '不逐项询问',
    '额外费用',
    '第二张改为横屏',
    '100KB',
    '三张 9:16',
  ])
    expect(rules).toContain(text)
  const article = readFileSync(
    'packages/prompts/copywriter/illustration.md',
    'utf8',
  )
  expect(article).toContain('三张配图按文章内容分别表现')
})

test('21:9 使用 16:9 高档映射和实际本地宽幅输出', async () => {
  const { service, generate, storage } = fixture()
  const result = await service.generate({
    prompt: '宽幅',
    aspectRatio: '21:9',
    resolution: '2K',
  })
  expect(generate.mock.calls[0][0]).toEqual({
    prompt: '宽幅',
    model: 'doubao-seedream-5-5-261028',
    size: '2816x1584',
    count: 1,
  })
  const file = Buffer.from((await storage.read(result.images[0].path))!)
  expect([file.readUInt32BE(16), file.readUInt32BE(20)]).toEqual([2520, 1080])
  expect(result.images[0].fileSize).toBe(file.length)
})

test('仅明确裁切才使用 cover，偏离请求比例时免费本地校正且保留真实原图', async () => {
  const { service, generate, storage } = fixture()
  const contained = await service.generate({
    prompt: '横屏封面',
    aspectRatio: '16:9',
  })
  expect(contained.images[0]).toMatchObject({
    width: 912,
    height: 513,
    ratio: '16:9',
  })
  expect(contained.warning).toContain('本地等比补透明边')
  expect(contained.modelSize).toBe('512x512')
  expect(contained.outputSize).toBe('912x513')
  expect(contained.meetsRequirements).not.toBe(false)
  expect(await storage.read(contained.original!.path)).toEqual(png)
  const cropped = await service.generate({
    prompt: '允许裁切的横屏封面',
    aspectRatio: '16:9',
    fit: 'cover',
  })
  expect(cropped.images[0]).toMatchObject({
    width: 512,
    height: 288,
    ratio: '16:9',
  })
  expect(cropped.warning).toContain('明确授权的中心裁切')
  expect(await storage.read(cropped.original!.path)).toEqual(png)
  expect(generate).toHaveBeenCalledTimes(2)
})

test('用户明确要求原生2K时，不能用本地插值冒充原生2K', async () => {
  const { service, generate, storage } = fixture()
  const result = await service.generate({
    prompt: '高清商品图',
    resolution: '2K',
    width: 1440,
    height: 1440,
  })
  expect(generate.mock.lastCall?.[0].size).toBe('2048x2048')
  expect(result).toMatchObject({
    modelSize: '512x512',
    outputSize: '1440x1440',
    meetsRequirements: false,
    images: [{ width: 1440, height: 1440 }],
  })
  expect(result.warning).toContain('模型原始像素低于明确请求的原生档位')
  expect(result.warning).toContain('本地插值放大')
  expect(await storage.read(result.original!.path)).toEqual(png)
  expect(generate).toHaveBeenCalledTimes(1)
})

test.each([
  ['470x200', '2.35:1'],
  ['252x108', '21:9'],
] as const)(
  '精确宽幅 %s 识别实际比例 %s，连续改图继承底图而非固定尺寸',
  async (size, ratio) => {
    const { service, generate } = fixture()
    const first = await service.generate({ prompt: '宽幅素材', size })
    expect(first.aspectRatio).toBe(ratio)
    expect(first.outputSize).toBe(size)
    const input = {
      prompt: '仅修改颜色',
      images: [
        {
          assetId: first.images[0].assetId,
          versionId: first.images[0].versionId,
        },
      ],
    }
    const next = await service.edit(input)
    expect(next.aspectRatio).toBe(ratio)
    expect(next.outputSize).toBe(size)
    expect(next.images[0].parentVersionId).toBe(first.images[0].versionId)
    expect(generate.mock.calls.map(([r]) => r.size)).toEqual([
      '1424x800',
      '1424x800',
    ])
  },
)

test('比例校正保存失败只交付原图，不再次调用模型', async () => {
  const { service, generate, storage } = fixture()
  const write = storage.write.bind(storage)
  let writes = 0
  storage.write = async (path, bytes) => {
    if (++writes === 2) throw Error('disk full')
    await write(path, bytes)
  }
  const result = await service.generate({ prompt: '横屏', aspectRatio: '16:9' })
  expect(result).toMatchObject({
    processingStatus: 'partial',
    meetsRequirements: false,
    modelSize: '512x512',
    outputSize: '512x512',
    images: [{ width: 512, height: 512 }],
  })
  expect(result.warning).toContain('保存失败')
  expect(await storage.read(result.images[0].path)).toEqual(png)
  expect(generate).toHaveBeenCalledTimes(1)
})

test('本地放大说明插值且不调用模型', async () => {
  const { service, generate } = fixture()
  const initial = (await service.generate({ prompt: '素材' })).images[0]
  const result = await service.edit({
    prompt: '本地放大',
    images: [{ assetId: initial.assetId }],
    mode: 'resize',
    width: 1024,
    height: 1024,
  })
  expect(result).toMatchObject({
    outputSize: '1024x1024',
    original: { versionId: initial.versionId },
  })
  expect(result.warning).toContain('本地插值放大')
  expect(result.modelSize).toBeUndefined()
  expect(generate).toHaveBeenCalledTimes(1)
})

test('比例调整在边长预算内保留非裁切主体', () => {
  expect(
    resizeTarget(
      { prompt: '横幅', aspectRatio: '16:9' },
      { width: 4096, height: 4096 },
    ),
  ).toEqual({ width: 4096, height: 2304 })
  expect(
    resizeTarget(
      { prompt: '竖幅', aspectRatio: '9:16' },
      { width: 4096, height: 4096 },
    ),
  ).toEqual({ width: 2304, height: 4096 })
})

test('生图技能提示词覆盖商业场景、文字核对、参考角色及真实输出', () => {
  const rules = readFileSync('packages/prompts/image/prompt-rules.md', 'utf8')
  for (const requirement of [
    '人像与纪实',
    '商品与电商',
    '文章封面与海报',
    '多参考图编辑',
    '不能声称文字已经正确',
    '不编造规格、认证或效果',
  ])
    expect(rules).toContain(requirement)
  const parameters = readFileSync(
    'packages/prompts/image/parameters.md',
    'utf8',
  )
  for (const requirement of [
    '免费本地补边',
    '原生像素不足',
    '不自动重提付费任务',
  ])
    expect(parameters).toContain(requirement)
})

test('同一底图先缩放再限重，压缩指定版本并保留另一尺寸及原件', async () => {
  const storage = { ...memoryStorage(), importImage: async () => png }
  const service = new ImageService(undefined, storage)
  const { image } = await service.inspect({ localPath: '原图.png' })
  const ref = ({ assetId, versionId }: typeof image) => ({ assetId, versionId })
  const resize = async (size: number) =>
    (
      await service.edit({
        prompt: '等比缩放',
        mode: 'resize',
        width: size,
        height: size,
        fit: 'contain',
        images: [ref(image)],
      })
    ).images[0]
  const square = await resize(480)
  expect(square.bytes).toBeGreaterThan(100000)
  const other = await resize(240)
  const result = (
    await service.edit({
      prompt: '压缩指定版本',
      mode: 'compress',
      maxBytes: 100000,
      images: [ref(square)],
    })
  ).images[0]
  expect(result).toMatchObject({
    width: 480,
    height: 480,
    parentVersionId: square.versionId,
  })
  const bytes = await storage.read(result.path)
  expect(bytes?.length).toBe(result.bytes)
  expect(result.bytes).toBeLessThanOrEqual(100000)
  expect(other.parentVersionId).toBe(image.versionId)
  expect((await storage.read(other.path))?.length).toBe(other.bytes)
  expect(png.equals((await storage.read(image.path))!)).toBe(true)
})
