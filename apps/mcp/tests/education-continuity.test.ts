import { test, expect, vi } from 'vitest'
import { mkdtemp, rm, symlink, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { educationTools } from '@metaontic/media-tools'
import { lessonFiles } from '../src/education/files.js'
import { unischool, category } from '../src/education/unischool.js'
import type { BrowserContext } from 'playwright-core'

async function temp(run: (dir: string) => Promise<void>) {
  const dir = await mkdtemp(join(tmpdir(), 'education-'))
  try {
    await run(dir)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}
function session(dir: string) {
  const files = lessonFiles(dir)
  const r = {
    seconds: 10,
    duration: 120,
    ended: false,
    paused: true,
    captions: ['Hello'],
  }
  const lesson = {
    url: 'https://teacher.unischool.cn/task/1',
    sample: async () => r,
    screenshot: vi.fn(),
  }
  const tools = educationTools(
    {
      current: async () => lesson,
      check: vi.fn(),
      loginStatus: vi.fn(),
      loginOpen: vi.fn(),
      loginClear: vi.fn(),
      selectLesson: vi.fn(),
      open: vi.fn(),
      close: vi.fn(),
      detail: vi.fn(),
      search: vi.fn(),
    },
    files.save,
    files,
  )
  const call = async (name: string, args: object = {}) =>
    tools.find((t) => t.name === 'education_' + name)!.execute(args) as Promise<
      Record<string, unknown>
    >
  return { lesson, call, r }
}
test('从本地快照在新服务恢复，保留原观察点且不重复计入未播放的尾部', () =>
  temp(async (dir) => {
    const a = session(dir)
    await a.call('lesson_analyze', { authorized: true })
    const { snapshotId } = await a.call('lesson_export')
    await a.call('platform_close')
    const b = session(dir)
    const args = { authorized: true, snapshotId, sameLessonConfirmed: true }
    await expect(
      b.call('lesson_resume', { authorized: true, snapshotId }),
    ).rejects.toThrow('INVALID_INPUT')
    b.lesson.url += '2'
    await expect(b.call('lesson_resume', args)).rejects.toThrow(
      'LESSON_CHANGED',
    )
    b.lesson.url = a.lesson.url
    b.r.duration = 200
    await expect(b.call('lesson_resume', args)).rejects.toThrow(
      'LESSON_CHANGED',
    )
    b.r.duration = 120
    b.r.seconds = 9
    await expect(b.call('lesson_resume', args)).rejects.toThrow(
      'BEFORE_CHECKPOINT',
    )
    b.r.seconds = 21
    b.r.captions = ['Ready?']
    expect(await b.call('lesson_resume', args)).toMatchObject({
      entries: 2,
      samples: 2,
    })
    expect(await b.call('lesson_export')).toMatchObject({
      entries: [{ text: 'Hello' }, { text: 'Ready?' }],
      gaps: [
        { from: 0, to: 10 },
        { from: 10, to: 21 },
        { from: 21, to: 120 },
      ],
    })
    await expect(b.call('lesson_resume', args)).rejects.toThrow(
      'SESSION_EXISTS',
    )
  }))
test('不读取任意路径、符号链接或损坏的快照', () =>
  temp(async (dir) => {
    const f = lessonFiles(dir),
      id = randomUUID()
    await expect(f.load('../oops')).rejects.toThrow('INVALID_SNAPSHOT')
    const src = join(dir, 'other.json')
    await writeFile(src, '{}')
    await symlink(src, join(dir, id + '.json'))
    await expect(f.load(id)).rejects.toThrow('INVALID_SNAPSHOT')
    const bad = randomUUID()
    await writeFile(join(dir, bad + '.json'), '{}')
    await expect(
      session(dir).call('lesson_resume', {
        authorized: true,
        snapshotId: bad,
        sameLessonConfirmed: true,
      }),
    ).rejects.toThrow('INVALID_SNAPSHOT')
  }))
test('本地 Word 导出包含分段可编辑文本，并隔离学生题单与教师答案', () =>
  temp(async (dir) => {
    const { call } = session(dir)
    const exportDoc = async (body: string) =>
      String(
        (
          await call('document_export', {
            title: '英语 & 复习',
            sections: [{ heading: '练习', body }],
          })
        ).path,
      )
    const student = await exportDoc('A < B\n第二题')
    const teacher = await exportDoc('答案：选 A')
    expect(student).not.toBe(teacher)
    expect((await readFile(student)).subarray(0, 2).toString()).toBe('PK')
    const xml = (path: string) =>
      execFileSync('unzip', ['-p', path, 'word/document.xml'], {
        encoding: 'utf8',
      })
    expect(xml(student)).toContain('A &lt; B')
    expect(xml(student)).toContain('第二题')
    expect(xml(student)).not.toContain('答案')
    expect(xml(teacher)).toContain('答案：选 A')
    await expect(
      call('document_export', { title: 'x', sections: [] }),
    ).rejects.toThrow('INVALID_INPUT')
  }))
test('默认不保留登录，仅按明确选择创建专用上下文，切换前需关闭', async () => {
  const ctx = { once: vi.fn(), pages: () => [p], close: vi.fn() }
  const p = {
    isClosed: () => false,
    goto: vi.fn(),
    context: () => ctx,
    url: () => category,
  }
  const remember = vi.fn(async () => ctx as unknown as BrowserContext)
  const app = unischool(async () => {
    throw Error('missing')
  }, remember)
  await expect(app.open()).rejects.toThrow()
  expect(remember).not.toHaveBeenCalled()
  await app.open(category, true)
  await expect(app.open()).rejects.toThrow('LOGIN_MODE')
  expect(remember).toHaveBeenCalledOnce()
  await app.close()
  expect(ctx.close).toHaveBeenCalledOnce()
})

test('专用窗口仅根据可见标志判断，重登与跳转不泄露页面内容，选课重新验证链接', async () => {
  let url = category
  let label = '登录'
  const target = baseUrl('/course/3/task/2')
  function baseUrl(path: string) {
    return 'https://teacher.unischool.cn' + path
  }
  const goto = vi.fn(async (next: string) => {
    url = next
  })
  const ctx = {
    once: vi.fn(),
    pages: () => [p],
    close: vi.fn(),
    newPage: vi.fn(),
    clearCookies: vi.fn(),
    newCDPSession: vi.fn(async () => ({ send })),
  }
  const send = vi.fn()
  const p = {
    context: () => ctx,
    url: () => url,
    isClosed: () => false,
    goto,
    locator: vi.fn(() => ({
      count: () => 0,
      filter: ({ hasText }: { hasText: RegExp }) => ({
        count: () => Number(hasText.test(label)),
      }),
      evaluateAll: () => [{ title: '课时', url: target }],
    })),
  }
  const app = unischool(vi.fn(), async () => ctx as unknown as BrowserContext)
  expect((await app.loginStatus()).state).toBe('closed')
  expect((await app.loginOpen(true)).state).toBe('login_required')
  label = '退出登录'
  expect((await app.loginOpen(true)).state).toBe('signed_in')
  expect(goto).toHaveBeenCalledOnce()
  label = '登录'
  expect((await app.loginStatus()).state).toBe('reauth_required')
  url = 'https://example.org/?secret=123'
  expect(await app.loginStatus()).toEqual({
    state: 'unknown',
    rememberLogin: true,
  })
  await expect(app.loginClear()).rejects.toThrow('LOGIN_MODE')
  label = '退出登录'
  url = baseUrl('/course/3')
  await expect(app.selectLesson(target + '1')).rejects.toThrow('SELECT_LESSON')
  expect(await app.selectLesson(target)).toEqual({ url: target })
  await app.close()
  await app.loginClear()
  expect(ctx.clearCookies).toHaveBeenCalledOnce()
  expect(send).toHaveBeenCalledWith('Storage.clearDataForOrigin', {
    origin: baseUrl(''),
    storageTypes: 'all',
  })
  expect(ctx.close).toHaveBeenCalledTimes(2)
})
