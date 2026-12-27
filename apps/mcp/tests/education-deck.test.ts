import { test, expect, vi } from 'vitest'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { educationTools } from '@metaontic/media-tools'
import { lessonFiles } from '../src/education/files.js'
import { unischool } from '../src/education/unischool.js'
import { connectorAuth } from '../src/education/auth.js'
import { unzipSync, strFromU8 } from 'fflate'

const slide = {
  heading: '同桌练习',
  activity: '两人一组',
  screen: 'Hello!',
  minutes: 5,
  notes: '教师先示范 & 观察',
}
const input = {
  title: '问好',
  subject: '英语',
  grade: '三年级',
  goal: '能问好',
  slides: [slide, { ...slide, screen: '练'.repeat(160) }],
}
const tasks = [{ question: '你好怎么说？', answer: '参考答案 Hello' }]
const materials = {
  analysis: { evidence: '00:15 学生问好', findings: '增加练习' },
  board: ['问好'],
  practice: tasks,
  homework: { basic: tasks, application: tasks, challenge: tasks },
}
const pixel =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
async function start(clean: (fn: () => Promise<void>) => void) {
  const dir = await mkdtemp(join(tmpdir(), 'deck-test-'))
  clean(() => rm(dir, { force: true, recursive: true }))
  const draw = vi.fn(async () => Buffer.from(pixel.split(',')[1], 'base64'))
  const files = lessonFiles(dir, draw)
  const tools = educationTools(unischool(), files.save, files)
  const call = async (name: string, data: unknown) =>
    tools
      .find((t) => t.name === 'education_' + name)!
      .execute(data) as ReturnType<typeof files.exportDeck>
  return { draw, call }
}
test('整套导出、分页、讲稿、学生卷隔离、按页另存并保留其余页', async ({
  onTestFinished,
}) => {
  const { call } = await start(onTestFinished)
  const kit = await call('kit_export', { ...input, materials })
  expect(kit).toMatchObject({
    complete: true,
    pages: 3,
    style: '趣味卡通型',
    minutes: 10,
  })
  const parts = unzipSync(await readFile(kit.files['备课资料.zip']))
  expect(Object.keys(parts)).toHaveLength(8)
  const doc = (name: string) =>
    strFromU8(unzipSync(parts[name + '.docx'])['word/document.xml'])
  expect(doc('教学设计')).toContain('P3')
  expect(doc('教师授课逐字稿')).toContain('教师先示范')
  expect(doc('课堂练习') + doc('分层课后作业')).not.toContain('参考答案')
  expect(doc('教师参考答案')).toContain('参考答案 Hello')
  const before = unzipSync(parts['授课课件.pptx'])
  expect(strFromU8(before['ppt/notesSlides/notesSlide1.xml'])).toContain(
    '教师先示范',
  )
  const changed = await call('slide_update', {
    deckId: kit.deckId,
    page: 2,
    changes: { screen: '新问题', notes: '请学生回答' },
  })
  expect(changed.deckId).not.toBe(kit.deckId)
  const after = unzipSync(await readFile(changed.files['授课课件.pptx']))
  for (const i of [1, 3])
    expect(after['ppt/slides/slide' + i + '.xml']).toEqual(
      before['ppt/slides/slide' + i + '.xml'],
    )
  expect(strFromU8(after['ppt/slides/slide2.xml'])).toContain('新问题')
  expect(
    strFromU8(
      unzipSync(await readFile(changed.files['教师授课逐字稿.docx']))[
        'word/document.xml'
      ],
    ),
  ).toContain('请学生回答')
  await expect(
    call('slide_update', {
      deckId: kit.deckId,
      page: 1,
      changes: { screen: '长'.repeat(180) },
    }),
  ).rejects.toThrow('DECK_LIMIT')
  await expect(
    call('slide_update', {
      deckId: '../foo',
      page: 1,
      changes: { screen: 'x' },
    }),
  ).rejects.toThrow('INVALID_INPUT')
})
test('六种样式嵌入本机 PNG，拒绝路径，单份课件不启动浏览器', async ({
  onTestFinished,
}) => {
  const { draw, call } = await start(onTestFinished)
  const designs = new Set()
  for (const style of [
    '简约教学型',
    '精品公开课型',
    '趣味卡通型',
    '国风文化型',
    '科技探索型',
    '学校模板',
  ]) {
    const r = await call('slides_export', {
      ...input,
      style,
      school: '实验小学',
      slides: [{ ...slide, illustration: pixel }],
    })
    const ppt = unzipSync(await readFile(r.files['授课课件.pptx']))
    expect(Object.keys(ppt).some((k) => k.endsWith('.png'))).toBe(true)
    designs.add(strFromU8(ppt['ppt/slides/slide1.xml']))
  }
  expect(designs.size).toBe(6)
  expect(draw).not.toHaveBeenCalled()
  await expect(
    call('slides_export', {
      ...input,
      slides: [{ ...slide, illustration: '/etc/hosts' }],
    }),
  ).rejects.toThrow('INVALID_INPUT')
})
test('缺少分析证据和板书渲染环境时只交付已有文件', async ({
  onTestFinished,
}) => {
  const { draw, call } = await start(onTestFinished)
  draw.mockRejectedValueOnce(Error('CHROME_MISSING'))
  const r = await call('kit_export', {
    ...input,
    materials: { ...materials, analysis: undefined },
  })
  expect(r.complete).toBe(false)
  expect(r.missing).toHaveLength(2)
  expect(
    Object.keys(unzipSync(await readFile(r.files['备课资料.zip']))),
  ).toHaveLength(6)
})
test('连接器校验密钥，拒绝占位符、无效密钥，独立本地导出不传密钥', async () => {
  const env = {
    METAONTIC_EDUCATION_AUTH: 'token',
    METAONTIC_API_KEY: '${METAONTIC_API_KEY}',
  }
  const verify = vi
    .fn()
    .mockResolvedValueOnce({ success: false, code: 'INVALID_API_KEY' })
    .mockResolvedValue({ success: true })
  const tool = 'education_slides_export'
  await connectorAuth({}, verify)(tool)
  await expect(connectorAuth({ ...env }, verify)(tool)).rejects.toThrow(
    'KEY_REQUIRED',
  )
  expect(verify).not.toHaveBeenCalled()
  env.METAONTIC_API_KEY = 'example'
  const auth = connectorAuth(env, verify)
  expect(env.METAONTIC_API_KEY).toBeUndefined()
  await expect(auth(tool)).rejects.toThrow('KEY_DENIED')
  await auth(tool)
  await auth(tool)
  expect(verify).toHaveBeenCalledTimes(2)
})

test('教师流程按实际页码计时，续页引用起始页，单页改标题保留自写讲稿', async ({
  onTestFinished,
}) => {
  const { call } = await start(onTestFinished)
  const kit = await call('kit_export', {
    ...input,
    materials: { ...materials, board: ['核心板书'] },
    slides: [...input.slides, { ...slide, minutes: 2, heading: '离堂检测' }],
  })
  const doc = async (files: typeof kit.files, name: string) =>
    strFromU8(
      unzipSync(await readFile(files[name + '.docx']))['word/document.xml'],
    )
  const plan = await doc(kit.files, '教学设计')
  expect(kit.minutes).toBe(12)
  for (const label of [
    '第 0–5 分钟 · P1',
    '接上页 · P3',
    '第 10–12 分钟 · P4',
    '核心板书',
    '教师先示范',
    '沿用 P2',
  ])
    expect(plan).toContain(label)
  const student =
    (await doc(kit.files, '课堂练习')) + (await doc(kit.files, '分层课后作业'))
  expect(student).not.toMatch(/教师先示范|核心板书|参考答案/)
  const update = (deckId: string, changes: Record<string, string>) =>
    call('slide_update', { deckId, page: 3, changes })
  const renamed = await update(kit.deckId, { heading: '跟读' })
  expect(await doc(renamed.files, '教师授课逐字稿')).toContain(
    '继续“跟读”。沿用 P2',
  )
  const edited = await update(renamed.deckId, { notes: '请同桌交换角色' })
  const final = await update(edited.deckId, { heading: '交换' })
  expect(await doc(final.files, '教师授课逐字稿')).toContain('请同桌交换角色')
  expect(final.minutes).toBe(12)
})
