import { chromium } from 'playwright-core'

// 与外研登录会话隔离。仅向空白页的画布写入文字，不加载页面或外部资源。
export async function boardPng(lines: string[]) {
  const browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    timeout: 10000,
  })
  try {
    const page = await browser.newPage({
      offline: true,
      viewport: { width: 1920, height: 1080 },
    })
    await page.evaluate((rows) => {
      const canvas = document.createElement('canvas')
      canvas.width = 1920
      canvas.height = 1080
      document.body.style.margin = '0'
      document.body.append(canvas)
      const ctx = canvas.getContext('2d')!
      ctx.fillStyle = '#153E37'
      ctx.fillRect(0, 0, 1920, 1080)
      ctx.fillStyle = '#EAD58C'
      ctx.fillRect(100, 185, 1720, 4)
      rows.forEach((row, i) => {
        ctx.fillStyle = i === 0 ? '#FFE7A3' : '#FFFFFF'
        ctx.font = i === 0 ? 'bold 62px sans-serif' : '48px sans-serif'
        ctx.fillText(row, 110, i === 0 ? 125 : 185 + i * 103, 1690)
      })
    }, lines)
    return await page.screenshot({ type: 'png' })
  } finally {
    await browser.close()
  }
}
