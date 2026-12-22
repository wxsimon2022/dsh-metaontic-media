function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => {
    const map: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    }
    return map[character]!
  })
}

function inline(value: string) {
  return escapeHtml(value)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
}

export function renderArticleHtml(
  markdown: string,
  embedded?: ReadonlyMap<string, string>,
) {
  const blocks: string[] = []
  const paragraph: string[] = []
  const flush = () => {
    if (!paragraph.length) return
    blocks.push('<p>' + inline(paragraph.join(' ')) + '</p>')
    paragraph.length = 0
  }
  const lines = markdown.replace(/\r\n/g, '\n').split('\n')
  let list: 'ul' | 'ol' | undefined
  const closeList = () => {
    if (list) blocks.push('</' + list + '>')
    list = undefined
  }
  for (const line of lines) {
    const quote = /^>\s+(.+)$/.exec(line)
    if (quote) {
      flush()
      closeList()
      blocks.push('<blockquote>' + inline(quote[1]!) + '</blockquote>')
      continue
    }
    if (/^---\s*$/.test(line)) {
      flush()
      closeList()
      blocks.push('<hr>')
      continue
    }
    const heading = /^(#{1,6})\s+(.+)$/.exec(line)
    const image =
      /^!\[([^\]]*)\]\((images\/[a-z0-9-]+\.(?:png|jpg|webp))\)$/.exec(line)
    const unordered = /^\s*[-*+]\s+(.+)$/.exec(line)
    const ordered = /^\s*\d+[.)]\s+(.+)$/.exec(line)
    if (heading || image || unordered || ordered || !line.trim()) {
      flush()
      if (!unordered && !ordered) closeList()
      if (heading) {
        const level = heading[1]!.length
        blocks.push(`<h${level}>${inline(heading[2]!)}</h${level}>`)
      } else if (image) {
        const src = embedded ? embedded.get(image[2]!) : image[2]
        if (src)
          blocks.push(
            `<figure><img src="${escapeHtml(src)}" alt="${escapeHtml(image[1]!)}" loading="lazy"><figcaption>${escapeHtml(image[1]!)}</figcaption></figure>`,
          )
        else blocks.push('<p>' + escapeHtml(image[1]!) + '</p>')
      } else if (unordered || ordered) {
        const next = unordered ? 'ul' : 'ol'
        if (list !== next) {
          closeList()
          blocks.push('<' + next + '>')
          list = next
        }
        blocks.push('<li>' + inline((unordered ?? ordered)![1]!) + '</li>')
      }
      continue
    }
    paragraph.push(line.trim())
  }
  flush()
  closeList()
  return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(/^#\s+(.+)$/m.exec(markdown)?.[1] ?? '图文文章预览')}</title>
<style>body{margin:0;background:#f5f6f8;color:#24282f;font:17px/1.85 system-ui,-apple-system,"PingFang SC",sans-serif}blockquote{margin:1.4em 0;padding:.6em 1em;border-left:4px solid #317260;background:#f2f8f6;color:#30463f}hr{border:0;border-top:1px solid #dde4e2;margin:2em 0}main{overflow-wrap:anywhere;max-width:760px;margin:36px auto;padding:40px 52px;background:white;box-shadow:0 8px 32px #18233412}h1,h2,h3{line-height:1.4;margin:1.5em 0 .65em}h1{font-size:2em;margin-top:0}figure{margin:2em 0;text-align:center}figure img{display:block;max-width:100%;height:auto;margin:auto;border-radius:8px}figcaption{font-size:.85em;color:#69717d;margin-top:.5em}p{margin:1em 0}ul,ol{padding-left:1.5em}@media(max-width:820px){main{margin:0;padding:24px 20px;box-shadow:none}}</style></head><body><main>${blocks.join('\n')}</main></body></html>`
}
