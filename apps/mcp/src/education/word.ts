import { strToU8, zipSync, unzipSync, strFromU8 } from 'fflate'

export interface TeachingDocument {
  title: string
  sections: { heading: string; body: string }[]
}

function xml(text: string) {
  return Buffer.from(text)
    .toString()
    .replace(
      /[^\u0009\u000A\u000D\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu,
      '',
    )
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
}

function paragraph(value: string, kind: 'title' | 'section' | 'body') {
  const [size, color] =
    kind === 'title'
      ? [38, '153558']
      : kind === 'section'
        ? [28, '08786F']
        : [23, '24394A']
  return `<w:p><w:pPr>${kind === 'body' ? '' : '<w:keepNext/>'}<w:spacing w:before="${kind === 'section' ? 220 : 0}" w:after="120" w:line="360" w:lineRule="auto"/>${kind === 'section' ? '<w:outlineLvl w:val="0"/>' : ''}</w:pPr><w:r><w:rPr><w:rFonts w:ascii="Calibri" w:eastAsia="微软雅黑" w:hAnsi="Calibri"/>${kind === 'body' ? '' : '<w:b/>'}<w:color w:val="${color}"/><w:sz w:val="${size}"/></w:rPr><w:t xml:space="preserve">${xml(value)}</w:t></w:r></w:p>`
}

// 最小 OOXML 文档。所有用户内容只作为文本，不能创建外部链接、宏或嵌入对象。
export function wordDocument({ title, sections }: TeachingDocument) {
  const paragraphs = [paragraph(title, 'title')]
  for (const { heading, body } of sections) {
    paragraphs.push(paragraph(heading, 'section'))
    for (const line of body.split(/\r\n?|\n/))
      paragraphs.push(paragraph(line, 'body'))
  }
  const main = `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${paragraphs.join('')}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1200" w:right="1200" w:bottom="1200" w:left="1200" w:header="600" w:footer="600" w:gutter="0"/></w:sectPr></w:body></w:document>`
  const bytes = zipSync({
    '[Content_Types].xml': strToU8(
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
    ),
    '_rels/.rels': strToU8(
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
    ),
    'word/document.xml': strToU8(main),
  })
  if (strFromU8(unzipSync(bytes)['word/document.xml']) !== main)
    throw Error('WORD_EXPORT')
  return bytes
}
