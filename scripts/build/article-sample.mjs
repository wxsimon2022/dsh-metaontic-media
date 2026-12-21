import { mkdir, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { deflateSync } from 'node:zlib'
import { composeArticle } from '../../packages/core/dist/index.js'

const output = resolve('.preview/article-sample')
const files = new Map()
const storage = {
  async read(path) {
    return files.get(path)
  },
  async write(path, data) {
    if (files.has(path)) throw Error('refusing to overwrite ' + path)
    files.set(path, data)
  },
  async exists(path) {
    return files.has(path)
  },
  async remove(path) {
    files.delete(path)
  },
}

function crc32(bytes) {
  let crc = 0xffffffff
  for (const byte of bytes) {
    crc ^= byte
    for (let bit = 0; bit < 8; bit++)
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0)
  }
  return (crc ^ 0xffffffff) >>> 0
}

function chunk(type, data) {
  const name = Buffer.from(type)
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length)
  const checksum = Buffer.alloc(4)
  checksum.writeUInt32BE(crc32(Buffer.concat([name, data])))
  return Buffer.concat([length, name, data, checksum])
}

function testLandscape(index) {
  const width = 640
  const height = 360
  const pixels = Buffer.alloc(height * (1 + width * 4))
  const palettes = [
    [
      [201, 226, 237],
      [219, 188, 133],
      [63, 131, 91],
    ],
    [
      [180, 216, 228],
      [174, 133, 87],
      [69, 123, 65],
    ],
    [
      [209, 225, 221],
      [190, 159, 117],
      [60, 121, 95],
    ],
    [
      [231, 213, 180],
      [204, 154, 87],
      [66, 114, 65],
    ],
  ]
  const [sky, soil, green] = palettes[index]
  const melon = [
    [87, 137, 69],
    [178, 125, 63],
    [79, 128, 90],
    [109, 148, 67],
  ][index]
  for (let y = 0; y < height; y++) {
    const line = y * (1 + width * 4)
    pixels[line] = 0
    for (let x = 0; x < width; x++) {
      const ground = y > 204 + Math.sin(x / 42 + index) * 20
      const variation = ((x * 13 + y * 7 + index * 19) % 23) - 11
      const color = ground
        ? y > 282 && Math.sin(x / 25 + index) > 0.4
          ? green
          : soil
        : sky
      const pixel = line + 1 + x * 4
      pixels[pixel] = Math.max(0, Math.min(255, color[0] + variation))
      pixels[pixel + 1] = Math.max(0, Math.min(255, color[1] + variation))
      pixels[pixel + 2] = Math.max(0, Math.min(255, color[2] + variation))
      pixels[pixel + 3] = 255
      const cx = [320, 180, 454, 370][index]
      const cy = [260, 286, 277, 246][index]
      const rx = [83, 62, 73, 56][index]
      const ry = [42, 30, 38, 28][index]
      if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 < 1) {
        pixels[pixel] = melon[0]
        pixels[pixel + 1] = melon[1]
        pixels[pixel + 2] = melon[2]
      }
    }
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8
  ihdr[9] = 6
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(pixels)),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

const fixtures = [
  'cover',
  'illustration-01',
  'illustration-02',
  'illustration-03',
]
const images = fixtures.map((slot, index) => {
  const assetId =
    '10000000-0000-4000-8000-' + String(index + 1).padStart(12, '0')
  const path = 'images/测试素材 ' + slot + '.png'
  const data = testLandscape(index)
  files.set(path, data)
  return {
    slot,
    assetId,
    alt: [
      '民勤蜜瓜与沙漠绿洲的测试封面图',
      '瓜农清晨查看藤蔓和果实的测试配图',
      '田间节水灌溉环境的测试配图',
      '成熟蜜瓜采收场景的测试配图',
    ][index],
    generated: {
      assetId,
      path,
      mimeType: 'image/png',
      width: 640,
      height: 360,
      bytes: data.length,
    },
  }
})

const markdown = `# 民勤蜜瓜：在沙漠绿洲里等一季甜

<!-- media:cover -->

清早的民勤，风从沙梁上走下来，田埂边已经有人开始一天的活计。有人弯腰理藤，有人沿着滴灌带查看水流，还有人蹲在瓜叶旁，轻轻托起一只刚长成的果实。远处是浅色的沙地，近处却铺开一片有层次的绿。这样的画面，是很多民勤人熟悉的夏天，也是这颗蜜瓜从土地里长出来的开头。

## 一、沙地边上的绿意

民勤位于河西走廊东北部，阳光足、降水少，风沙和干燥是当地农业绕不开的环境。村民说，种瓜不能只看天，也不能只看地，什么时候下种、怎样护苗、哪几天要留意温度，都要跟着当年的天气调整。田间经验不是一句抽象的“会种”，而是每天走到地里，观察叶片颜色、藤蔓长势和土壤湿度，再决定接下来做什么。

过去，人们常把沙地和贫瘠联系在一起。如今走进种植区，能看到一垄垄瓜藤顺着地势铺开。沙土升温快，日照也足，瓜农便用覆盖、整枝和灌溉管理来照料作物。每个环节都不复杂，却需要耐心：幼苗刚缓过来时要看护，藤蔓伸展后要整理，果实坐稳后还要避免枝叶互相挤压。看似平常的农事，串起来就是一季蜜瓜的生长节奏。

<!-- media:illustration-01 -->

## 二、把水用在根边

在缺水地区种植，水怎么用和水从哪里来一样重要。田里常见的滴灌带沿着垄沟铺开，水慢慢送到作物根部，减少大水漫灌造成的浪费。瓜农会结合土壤、苗情和天气来调节灌溉时间；遇上连续高温，观察就要更勤一些，遇上温度回落，也要避免浇水过量。

节水设备提供了帮助，真正把事情做稳的仍是日常管理。农户要清理过滤部件，检查管线有没有堵塞，还要留意不同地块的生长差异。离水源远近、土质细粗、风口位置，都可能让同一片田里的作物表现不同。经验丰富的人不会只照搬上一年的安排，而是边做边看，把手头的办法调整到适合当下。

<!-- media:illustration-02 -->

## 三、一颗瓜慢慢长成

蜜瓜不是一夜之间变甜的。开花、坐果、膨大，每一步都有自己的时间。果实还小时，瓜农会根据长势进行疏果，让植株把养分留给更合适的果实；果实逐渐长大后，田间巡看又多了一项工作：看有没有压伤、晒伤或病虫害迹象。很多时候，判断来自眼睛和手感，也来自一季一季积累下来的对照。

民勤昼夜温差明显，白天的日照和夜里的凉意共同影响成熟过程。对消费者来说，最直接的感受是香气和口感；对种植户来说，甜味之外还有分级、采摘时间和运输安排。采早了，风味还没完全出来；采晚了，运输和保存又要更谨慎。因此，什么时候下地采收，常常要综合看果实状态、天气变化和订单需求。

<!-- media:illustration-03 -->

## 四、从田间走向餐桌

成熟的果实被轻轻托起，确认外观和成熟度后放进筐里。采收时的动作看上去熟练，却并不粗心：瓜皮要少受碰撞，果柄处理要合适，装筐也不能挤压。之后还要经过分选、包装和运输，才能从村庄的田间来到城市的市场，或者送到远方的消费者手中。

每一颗蜜瓜背后都有一段具体的劳动。它可能来自某个家庭承包的几亩地，也可能来自合作社共同管理的种植区。有人负责农事，有人协调包装，有人联系销售。产地的变化不仅体现在田里的设备，也体现在人们组织生产和连接市场的方式上。对种植户来说，收成好坏关系到一年的投入；对消费者来说，一口清甜让陌生的地名有了真实的味道。

## 结语：把一季的心意带回家

民勤蜜瓜的甜，来自阳光、土地和细致照料，也来自一群人对季节的耐心。风沙仍在，干燥仍是日常，田地里的人们却用一项项具体的农事，让绿意在沙地边延伸。下一次切开蜜瓜时，或许会想起这段从田间到餐桌的路：一颗果实很小，一季生活却在其中。
`

const composed = await composeArticle(
  {
    markdown,
    images: images.map(({ slot, assetId, alt }) => ({ slot, assetId, alt })),
  },
  storage,
  (assetId) => images.find((image) => image.assetId === assetId)?.generated,
)

await mkdir(join(output, 'images'), { recursive: true })
await writeFile(join(output, 'article.md'), composed.markdown)
await writeFile(
  join(output, 'article.html'),
  await storage.read(composed.htmlPath),
)
for (const image of composed.images)
  await writeFile(
    join(output, 'images', image.relativePath),
    await storage.read(image.path),
  )
await writeFile(
  join(output, 'README.txt'),
  '本样例仅验证图片插入和图文排版。四张 PNG 为本地脚本绘制的合成测试素材，不是 AI 模型生成图片。\n',
)
console.log(output)
