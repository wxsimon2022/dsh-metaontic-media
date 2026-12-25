import {
  chromium,
  type Browser,
  type BrowserContext,
  type Page,
} from 'playwright-core'

import { homedir } from 'node:os'
import { join } from 'node:path'
import { mkdir, lstat } from 'node:fs/promises'

async function persistent() {
  const dir = join(homedir(), 'MetaOntic', 'unischool-profile')
  await mkdir(dir, { mode: 0o700, recursive: true })
  if (!(await lstat(dir)).isDirectory()) throw Error('PROFILE_BUSY')
  return chromium.launchPersistentContext(dir, {
    channel: 'chrome',
    headless: false,
  })
}

const origin = 'https://teacher.unischool.cn'
export const category = origin + '/course/explore/jxjn?subCategory=xxyy'
export function allowed(value: string, task = false) {
  try {
    const u = new URL(value)
    return (
      u.origin === origin &&
      !u.username &&
      !u.password &&
      !u.hash &&
      (u.href === category ||
        (!u.search &&
          (u.pathname === '/' ||
            /^\/(course|course_set)\/\d+\/?$/.test(u.pathname) ||
            (task && /^\/(course\/\d+\/)?task\/\d+\/?$/.test(u.pathname)))))
    )
  } catch {
    return false
  }
}

export function unischool(
  launch: () => Promise<Browser> = () =>
    chromium.launch({ channel: 'chrome', headless: false }),
  remember: () => Promise<BrowserContext> = persistent,
) {
  let browser: Browser | undefined
  let saved: BrowserContext | undefined
  let main: Page | undefined
  async function start() {
    try {
      return await launch()
    } catch (error) {
      if (
        error instanceof Error &&
        /not found|doesn.t exist|executable.*missing/i.test(error.message)
      )
        throw Error('CHROME_MISSING')
      throw Error('CHROME_START_FAILED')
    }
  }
  function page(course = false) {
    const p = main?.context().pages().at(-1)
    if (!p || p.isClosed()) throw Error('BROWSER_CLOSED')
    if (!allowed(p.url(), true)) throw Error('LOGIN_OR_REDIRECT')
    if (
      (course &&
        !/^\/(course|course_set|task)\//.test(new URL(p.url()).pathname)) ||
      (course && p.url() === category)
    )
      throw Error('SELECT_LESSON')
    return p
  }
  async function links(p: Page, task: boolean, keyword = '') {
    const url = p.url()
    const items = await p.locator('a[href]:visible').evaluateAll((nodes) =>
      nodes.map((a) => ({
        title: (a as HTMLAnchorElement).innerText.trim().slice(0, 160),
        url: (a as HTMLAnchorElement).href,
      })),
    )
    if (p.url() !== url) throw Error('页面已改变')
    const found = new Map<string, string>()
    for (const a of items) {
      if (
        !a.title ||
        !allowed(a.url, task) ||
        !a.title.toLowerCase().includes(keyword.toLowerCase())
      )
        continue
      if (
        !(task ? /\/task\/\d+/ : /^\/(course|course_set)\/\d+/).test(
          new URL(a.url).pathname,
        )
      )
        continue
      found.set(a.url, a.title)
      if (found.size >= 80) break
    }
    return Array.from(found, ([url, title]) => ({ title, url }))
  }
  return {
    async check() {
      if (saved || browser?.isConnected()) return { ready: true }
      const test = await start()
      await test.close()
      return { ready: true }
    },
    async open(url = category, rememberLogin = false) {
      if (!allowed(url)) throw Error('只支持外研首页、小学英语分类及课程详情')
      if (
        (saved && !rememberLogin) ||
        (browser?.isConnected() && rememberLogin)
      )
        throw Error('LOGIN_MODE')
      if (rememberLogin) {
        if (!saved) {
          try {
            saved = await remember()
          } catch {
            throw Error('PROFILE_BUSY')
          }
          const current = saved
          current.once('close', () => {
            if (saved === current) {
              saved = undefined
              main = undefined
            }
          })
        }
        main = saved.pages().at(-1) ?? (await saved.newPage())
      } else if (!browser?.isConnected()) {
        browser = await start()
        main = await browser.newPage()
      }
      const p = main!.context().pages().at(-1)
      if (!p) throw Error('请关闭并重新打开')
      await p.goto(url, { waitUntil: 'domcontentloaded', timeout: 25000 })
      page()
      return url
    },
    search: (keyword: string) => links(page(), false, keyword),
    async detail() {
      const p = page(true)
      const url = p.url()
      const lessons = await links(p, true)
      const title = (await p.title()).slice(0, 160)
      if (p.url() !== url) throw Error('网页变更')
      return { title, url, lessons }
    },
    async current() {
      const p = page(true)
      const url = p.url()
      if (await p.locator('input[type=password]:visible').count())
        throw Error('LOGIN_OR_REDIRECT')
      for (const frame of p.frames()) {
        const locator = frame.locator('video:visible').first()
        if (!(await locator.count())) continue
        const handle = await locator.elementHandle({ timeout: 3000 })
        if (!handle) continue
        const video = handle
        const source = await video.evaluate(
          (el) => (el as HTMLVideoElement).currentSrc,
        )
        function check() {
          if (page(true) !== p || p.url() !== url) throw Error('LESSON_CHANGED')
        }
        async function sample() {
          check()
          const reading = await video.evaluate((el, src) => {
            const v = el as HTMLVideoElement
            if (
              !v.isConnected ||
              v.currentSrc !== src ||
              !v.getClientRects().length ||
              getComputedStyle(v).visibility !== 'visible'
            )
              throw Error('LESSON_CHANGED')
            return {
              seconds: v.currentTime,
              duration: v.duration,
              paused: v.paused,
              ended: v.ended,
              visibleTrack: Array.from(v.textTracks).some(
                (t) =>
                  t.mode === 'showing' &&
                  ['captions', 'subtitles'].includes(t.kind),
              ),
              captions: Array.from(v.textTracks)
                .filter(
                  (t) =>
                    t.mode === 'showing' &&
                    ['captions', 'subtitles'].includes(t.kind),
                )
                .flatMap((t) =>
                  Array.from(t.activeCues ?? [], (c) => (c as VTTCue).text),
                )
                .filter(Boolean)
                .slice(0, 8)
                .map((t) => t.slice(0, 500)),
            }
          }, source)
          check()
          return reading
        }
        return {
          url,
          sample,
          async screenshot() {
            await sample()
            const data = await video.screenshot({
              type: 'jpeg',
              quality: 70,
              timeout: 5000,
            })
            await sample()
            return data.toString('base64')
          },
        }
      }
      throw Error('NO_VIDEO')
    },
    async close() {
      const old = saved ?? browser
      saved = undefined
      browser = undefined
      main = undefined
      await old?.close()
    },
  }
}
