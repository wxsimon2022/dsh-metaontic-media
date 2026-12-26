import { test, expect, vi, afterEach } from 'vitest'
import { educationTools } from '@metaontic/media-tools'
import { allowed, category, unischool } from '../src/education/unischool.js'

afterEach(() => {
  vi.useRealTimers()
})
const base = 'https://teacher.unischool.cn'
test('外研只打开受支持课程，拒绝外站、凭证、查询参数和直接打开课时', async () => {
  const launch = vi.fn()
  for (const url of [
    'https://teacher.unischool.cn.example.com/',
    base + '/course/1?token=secret',
    'https://x@teacher.unischool.cn/',
    base + '/course/4/task/1',
    'file:///tmp/test',
  ]) {
    await expect(unischool(launch).open(url)).rejects.toThrow()
  }
  expect(launch).not.toHaveBeenCalled()
  for (const url of [
    category,
    base + '/',
    base + '/course/123',
    base + '/course_set/42',
  ])
    expect(allowed(url)).toBe(true)
  expect(allowed(base + '/course/4/task/1', true)).toBe(true)
})

function setup() {
  vi.useFakeTimers()
  const r = {
    seconds: 0,
    duration: 150,
    paused: false,
    ended: false,
    captions: ['Ready?'],
  }
  const lesson = {
    url: base + '/task/1',
    sample: vi.fn(async () => ({ ...r })),
    screenshot: vi.fn(async () => 'abc'),
  }
  const save = vi.fn(async (json: string) => {
    JSON.parse(json)
    return 'snapshot.json'
  })
  const close = vi.fn()
  const tools = educationTools(
    {
      check: vi.fn(async () => ({ ready: true })),
      loginStatus: vi.fn(),
      loginOpen: vi.fn(),
      loginClear: vi.fn(),
      selectLesson: vi.fn(),
      open: vi.fn(),
      detail: vi.fn(),
      search: vi.fn(),
      current: async () => lesson,
      close,
    },
    save,
    { load: vi.fn(), word: vi.fn(), loadDeck: vi.fn(), exportDeck: vi.fn() },
  )
  const call = async (name: string, args: object = {}) =>
    tools.find((t) => t.name === 'education_' + name)!.execute(args)
  return { call, tools, save, r, lesson, close }
}
const yes = { authorized: true }
test('不接受隐式采样授权，默认不传截图，不接收密钥', async () => {
  const { tools, call, lesson } = setup()
  expect(new Set(tools.map((t) => t.name)).size).toBe(20)
  await expect(call('lesson_analyze')).rejects.toThrow()
  await expect(
    call('lesson_analyze', { ...yes, token: 'invalid' }),
  ).rejects.toThrow()
  expect(lesson.sample).not.toHaveBeenCalled()
  await call('lesson_view', yes)
  expect(lesson.screenshot).not.toHaveBeenCalled()
  expect(await call('lesson_view', { ...yes, screenshot: true })).toMatchObject(
    { jpeg: 'abc' },
  )
})
test('暂停恢复、去重、跳播和无字幕缺口，关闭清空记录', async () => {
  const { call, r, save, close } = setup()
  await call('lesson_analyze', yes)
  await expect(call('lesson_analyze', yes)).rejects.toThrow()
  await expect(call('platform_open')).rejects.toThrow()
  r.seconds = 1
  r.paused = true
  await vi.advanceTimersByTimeAsync(2000)
  expect(await call('lesson_status')).toMatchObject({
    state: 'paused',
    entries: 1,
    samples: 2,
  })
  r.seconds = 61
  r.paused = false
  r.captions = ['Work in pairs']
  await call('lesson_resume', yes)
  r.seconds = 62
  r.captions = []
  await vi.advanceTimersByTimeAsync(1000)
  r.seconds = 150
  r.ended = true
  await vi.advanceTimersByTimeAsync(1000)
  expect(await call('lesson_export')).toMatchObject({
    state: 'ended',
    nextOffset: null,
    gapCount: 2,
  })
  expect(JSON.parse(save.mock.calls[0][0])).toMatchObject({
    segments: [{ questions: [0] }, { activities: [61] }],
    gaps: [
      { from: 1, to: 61 },
      { from: 62, to: 150 },
    ],
  })
  await call('platform_close')
  expect(close).toHaveBeenCalledOnce()
  await expect(call('lesson_status')).rejects.toThrow()
})
test('切换课时或倒退中断，分页不重复写文件', async () => {
  const { call, lesson, r, save } = setup()
  await call('lesson_analyze', yes)
  for (let i = 1; i <= 21; i++) {
    r.seconds = i
    r.captions = [String(i)]
    await vi.advanceTimersByTimeAsync(1000)
  }
  lesson.sample.mockRejectedValueOnce(Error('changed'))
  await vi.advanceTimersByTimeAsync(1000)
  expect(await call('lesson_status')).toMatchObject({
    state: 'interrupted',
    entries: 22,
  })
  r.seconds = 1
  await expect(call('lesson_resume', yes)).rejects.toThrow()
  expect(await call('lesson_export')).toMatchObject({ nextOffset: 20 })
  expect(await call('lesson_export', { offset: 20 })).toMatchObject({
    entries: [{ at: 20 }, { at: 21 }],
    nextOffset: null,
  })
  expect(save).toHaveBeenCalledOnce()
})

test('Chrome 自检区分缺失与启动失败，不泄露路径', async () => {
  const { failure } = await import('../src/education/errors.js')
  for (const [reason, expected] of [
    ['chrome not found /private', 'CHROME_MISSING'],
    ['display /private', 'CHROME_START_FAILED'],
  ]) {
    const app = unischool(async () => {
      throw Error(reason)
    })
    await expect(app.check()).rejects.toThrow(expected)
  }
  expect(failure(Error('unexpected /private'))).not.toContain('/private')
  expect(JSON.parse(failure(Error('SELECT_LESSON'))).code).toBe('SELECT_LESSON')
})
test('连续无字幕时提前暂停，恢复后重新检测', async () => {
  const { call, r } = setup()
  expect(await call('environment_check')).toEqual({ ready: true })
  r.captions = []
  await call('lesson_analyze', yes)
  for (let i = 1; i < 15; i++) {
    r.seconds = i
    await vi.advanceTimersByTimeAsync(1000)
  }
  expect(await call('lesson_status')).toMatchObject({
    state: 'paused',
    warning: 'NO_CAPTIONS',
    entries: 0,
    remainingMediaSeconds: 136,
  })
  r.captions = ['Good morning!']
  expect(await call('lesson_resume', yes)).toMatchObject({
    state: 'running',
    entries: 1,
    warning: undefined,
  })
  await call('platform_close')
})

test('保留登录、清除和切换课时有独立边界', async () => {
  const { call } = setup()
  for (const [name, args] of [
    ['login_open', { rememberLogin: true }],
    ['login_clear', {}],
    ['login_clear', { confirmed: false }],
    ['login_wait', { seconds: 16 }],
    ['login_status', { password: 'x' }],
  ] as const) {
    await expect(call(name, args)).rejects.toThrow('INVALID_INPUT')
  }
  await call('lesson_analyze', yes)
  await expect(
    call('lesson_select', { url: base + '/task/1' }),
  ).rejects.toThrow('SESSION_EXISTS')
  await expect(call('login_clear', { confirmed: true })).rejects.toThrow(
    'SESSION_EXISTS',
  )
  await call('platform_close')
})
