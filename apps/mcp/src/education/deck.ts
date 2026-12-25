import PptxGenJS from 'pptxgenjs'
import { unzipSync, zipSync } from 'fflate'
import { teachingDocuments, type TeachingDeck } from '@metaontic/media-tools'
import { wordDocument } from './word.js'

const palettes = {
  简约教学型: ['FAFCFB', '183C40', '008175'],
  精品公开课型: ['132642', 'FFFFFF', 'F6C464'],
  趣味卡通型: ['FFF6DD', '3A3064', 'F0704E'],
  国风文化型: ['F7F2E7', '304338', 'A8382A'],
  科技探索型: ['102B38', 'ECFCFE', '4EE5C4'],
  学校模板: ['FFFFFF', '153B64', '17569C'],
}

function imageSize(data: string) {
  const png = Buffer.from(data.split(',')[1], 'base64')
  if (
    png.length < 45 ||
    png.toString('ascii', 12, 16) !== 'IHDR' ||
    png.toString('ascii', png.length - 8, png.length - 4) !== 'IEND'
  )
    throw Error('INVALID_INPUT')
  const width = png.readUInt32BE(16),
    height = png.readUInt32BE(20)
  if (!width || !height || width * height > 16000000)
    throw Error('INVALID_INPUT')
  const scale = Math.min(4.5 / width, 3.9 / height)
  return { w: width * scale, h: height * scale }
}
export async function presentation(deck: TeachingDeck) {
  const ppt = new PptxGenJS()
  ppt.layout = 'LAYOUT_WIDE'
  ppt.author = 'MetaOntic'
  ppt.title = deck.title
  const style = deck.style ?? '简约教学型'
  const [background, color, accent] = palettes[style]
  const fontFace = style === '国风文化型' ? 'SimSun' : 'Microsoft YaHei'
  for (const [i, p] of deck.pages.entries()) {
    const s = ppt.addSlide()
    s.background = { color: background }
    const shape = (
      x: number,
      y: number,
      w: number,
      h: number,
      kind: 'rect' | 'ellipse' | 'roundRect' = 'rect',
      fill = accent,
    ) =>
      s.addShape(ppt.ShapeType[kind], {
        x,
        y,
        w,
        h,
        fill: { color: fill },
        line: { transparency: 100 },
      })
    const label = (
      value: string,
      x: number,
      y: number,
      w: number,
      h: number,
      size: number,
      bold = false,
      ink = color,
    ) =>
      s.addText(value, {
        x,
        y,
        w,
        h,
        fontFace,
        fontSize: size,
        color: ink,
        bold,
        margin: 0,
        paraSpaceAfter: 0,
        fit: 'shrink',
        valign: 'middle',
      })
    switch (style) {
      case '简约教学型':
        shape(0.55, 0.98, 0.08, 0.75)
        break
      case '精品公开课型':
        shape(0.8, 0.39, 0.65, 0.05)
        shape(0.8, 1.92, 2.1, 0.06)
        break
      case '趣味卡通型':
        shape(0.48, 2.02, 12.35, 4.49, 'roundRect', 'FFFFFF')
        shape(11.96, 0.36, 0.6, 0.6, 'ellipse')
        shape(11.45, 0.8, 0.28, 0.28, 'ellipse', 'F3BF27')
        break
      case '国风文化型':
        shape(12.1, 1, 0.32, 0.62)
        shape(0.55, 0.44, 0.025, 6.58)
        break
      case '科技探索型':
        for (let k = 0; k < 6; k++) shape(11.12 + k * 0.23, 0.48, 0.12, 0.13)
        shape(0.55, 2.12, 0.03, 4.23)
        break
      case '学校模板':
        shape(0, 0, 13.33, 0.83)
        shape(0, 7.34, 13.33, 0.16)
        break
    }
    label(
      style === '学校模板' ? deck.school! : deck.grade + '  /  ' + deck.subject,
      style === '精品公开课型' ? 1.65 : 0.84,
      0.21,
      9.3,
      0.4,
      15,
      true,
      style === '学校模板' ? 'FFFFFF' : color,
    )
    label(
      p.heading,
      0.84,
      0.87,
      10.46,
      1,
      p.heading.length > 20 ? 26 : 35,
      true,
    )
    const lines = p.screen.split('\n')
    const fontSize = Math.min(
      lines.length > 4 ? 26 : 32,
      Math.floor(
        (p.illustration ? 462 : 790) /
          Math.max(...lines.map((l) => Array.from(l).length), 1),
      ),
    )
    const step = lines.length > 4 ? 0.65 : 0.83
    lines.forEach((line, j) => {
      if (line)
        label(
          line,
          1,
          4.23 + (j - lines.length / 2) * step,
          p.illustration ? 6.65 : 11.25,
          step,
          fontSize,
        )
    })
    if (p.illustration) {
      const { w, h } = imageSize(p.illustration)
      s.addImage({
        data: p.illustration,
        x: 10.1 - w / 2,
        y: 4.23 - h / 2,
        w,
        h,
      })
    }
    label(deck.title, 0.85, 6.78, 9.65, 0.35, 14)
    label(
      String(i + 1).padStart(2, '0') + '  /  ' + deck.pages.length,
      11.33,
      6.73,
      1.35,
      0.45,
      16,
      true,
    )
    s.addNotes(
      'P' +
        (i + 1) +
        ' · ' +
        (p.minutes ? p.minutes + ' 分钟' : '接上页') +
        '\n' +
        p.activity +
        '\n' +
        p.notes,
    )
  }
  const bytes = (await ppt.write({
    outputType: 'uint8array',
    compression: true,
  })) as Uint8Array
  const files = unzipSync(bytes)
  for (let i = 1; i <= deck.pages.length; i++) {
    if (
      !files['ppt/slides/slide' + i + '.xml']?.length ||
      !files['ppt/notesSlides/notesSlide' + i + '.xml']?.length
    )
      throw Error('DECK_EXPORT')
  }
  return bytes
}
export async function assemble(
  deck: TeachingDeck,
  render: (lines: string[]) => Promise<Uint8Array>,
) {
  const ppt = await presentation(deck)
  const parts: Record<string, Uint8Array> = { '授课课件.pptx': ppt }
  const missing: string[] = []
  if (deck.materials) {
    for (const { name, sections } of teachingDocuments(deck)) {
      parts[name + '.docx'] = wordDocument({
        title: deck.title + ' · ' + name,
        sections,
      })
    }
    if (!deck.materials.analysis)
      missing.push('公开课分析报告（未提供实录分析）')
    try {
      const png = await render([deck.title, ...deck.materials.board])
      if (Buffer.from(png).readUInt32BE(0) !== 0x89504e47) throw Error()
      parts['板书设计.png'] = png
    } catch {
      missing.push('板书设计 PNG（检查本机 Chrome 与中文字体）')
    }
    const zip = zipSync(parts, { level: 0 })
    const contents = unzipSync(zip)
    for (const key of Object.keys(parts))
      if (!Buffer.from(parts[key]).equals(contents[key]))
        throw Error('DECK_EXPORT')
    parts['备课资料.zip'] = zip
  }
  return { parts, missing }
}
