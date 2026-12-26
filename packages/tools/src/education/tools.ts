import {
  deckSchema,
  kitSchema,
  updateSchema,
  plan,
  revise,
  type DeckFiles,
} from './deck.js'
import { z } from 'zod/v4'
import { LessonNotes, type Classroom } from './lesson.js'

const documentSchema = z.strictObject({
  title: z.string().trim().min(1).max(120),
  sections: z
    .array(
      z.strictObject({
        heading: z.string().trim().min(1).max(120),
        body: z.string().trim().min(1).max(12000),
      }),
    )
    .min(1)
    .max(100)
    .refine(
      (items) =>
        items.reduce((sum, s) => sum + s.body.length, 0) <= 120000 &&
        items.reduce((sum, s) => sum + s.body.split(/\r\n?|\n/).length, 0) <=
          3000,
    ),
})
export function educationTools(
  browser: Classroom,
  save: (json: string) => Promise<string>,
  files: DeckFiles & {
    load: (id: string) => Promise<unknown>
    word: (data: z.infer<typeof documentSchema>) => Promise<string>
  },
) {
  let notes: LessonNotes | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  function schedule(job: LessonNotes) {
    if (job !== notes || !job.running) return
    timer = setTimeout(async () => {
      try {
        await job.read()
        schedule(job)
      } catch {
        job.interrupt()
      }
    }, 1000)
  }
  function active() {
    if (!notes) throw Error('NO_SESSION')
    return notes
  }
  const empty = z.strictObject({})
  const consent = z.strictObject({
    authorized: z.literal(true).describe('教师已授权处理本课字幕'),
  })
  function tool<S extends z.ZodObject>(
    id: string,
    description: string,
    schema: S,
    run: (args: z.infer<S>) => Promise<unknown>,
  ) {
    return {
      name: 'education_' + id,
      description,
      inputSchema: {
        ...z.toJSONSchema(schema, { target: 'draft-7', io: 'input' }),
        type: 'object' as const,
      },
      execute: (args: unknown) => {
        const parsed = schema.safeParse(args)
        if (!parsed.success) throw Error('INVALID_INPUT')
        return run(parsed.data)
      },
    }
  }
  const tools = [
    tool(
      'environment_check',
      '检查本机桌面 Chrome 能否启动。未打开时短暂启动空白窗口后关闭，不访问外研网站。',
      empty,
      () => browser.check(),
    ),
    tool(
      'login_status',
      '检查专用窗口可见登录标志，不打开窗口。unknown 请教师核对，登录不代表课程授权。',
      empty,
      () => browser.loginStatus(),
    ),
    tool(
      'login_open',
      '打开或复用外研专用窗口，由教师登录。仅教师确认个人电脑保留登录时两个参数均传 true。',
      z.strictObject({
        rememberLogin: z.boolean().optional(),
        personalDeviceConfirmed: z.literal(true).optional(),
      }),
      async ({ rememberLogin = false, personalDeviceConfirmed }) => {
        if (rememberLogin && !personalDeviceConfirmed)
          throw Error('INVALID_INPUT')
        if (notes) throw Error('SESSION_EXISTS')
        return browser.loginOpen(rememberLogin)
      },
    ),
    tool(
      'login_wait',
      '短暂等待教师手动登录，超时请询问教师，禁止循环重试。',
      z.strictObject({ seconds: z.number().int().min(1).max(15).optional() }),
      async ({ seconds = 5 }) => {
        for (let i = 0; ; i++) {
          const result = await browser.loginStatus()
          if (result.state === 'signed_in' || result.state === 'closed')
            return { ...result, timedOut: false }
          if (i >= seconds) return { ...result, timedOut: true }
          await new Promise((resolve) => setTimeout(resolve, 1000))
        }
      },
    ),
    tool(
      'login_clear',
      '仅经教师明确确认且关闭窗口后清除专用配置的所有 Cookie 和外研教师站点数据，不删除课件。',
      z.strictObject({ confirmed: z.literal(true) }),
      async () => {
        if (notes) throw Error('SESSION_EXISTS')
        return browser.loginClear()
      },
    ),
    tool(
      'platform_open',
      '在专用 Chrome 打开外研小学英语分类或指定课程，教师自行登录。仅经教师明确同意且使用个人电脑时设置 rememberLogin=true，复用本机专用配置。',
      z.strictObject({
        url: z.string().max(512).optional(),
        rememberLogin: z.boolean().optional(),
      }),
      async ({ url, rememberLogin = false }) => {
        if (notes?.running) throw Error('请先暂停')
        return { url: await browser.open(url, rememberLogin), rememberLogin }
      },
    ),
    tool(
      'course_search',
      '按标题筛选当前页可见课程，不代表全站搜索。',
      z.strictObject({ keyword: z.string().trim().max(100).optional() }),
      async ({ keyword }) => ({
        scope: '当前页',
        courses: await browser.search(keyword ?? ''),
      }),
    ),
    tool('course_detail', '查看当前课页标题与地址。', empty, async () => {
      const { title, url } = await browser.detail()
      return { title, url }
    }),
    tool(
      'lesson_list',
      '列出当前课程页可见的课时链接，教师在浏览器中选择。',
      empty,
      async () => ({ lessons: (await browser.detail()).lessons }),
    ),
    tool(
      'lesson_select',
      '仅打开教师选择的当前课程可见课时链接，不启动采样。',
      z.strictObject({ url: z.string().max(512) }),
      async ({ url }) => {
        if (notes) throw Error('SESSION_EXISTS')
        return browser.selectLesson(url)
      },
    ),
    tool(
      'lesson_view',
      '读取当前播放进度和字幕。仅在明确授权截取并交给宿主时启用 screenshot。',
      consent.extend({ screenshot: z.boolean().optional() }),
      async ({ screenshot }) => {
        const v = await browser.current()
        return {
          ...(await v.sample()),
          ...(screenshot ? { jpeg: await v.screenshot() } : {}),
        }
      },
    ),
    tool(
      'lesson_analyze',
      '授权后从当前播放位置每秒采样字幕。暂停时停止。已有记录须先导出并关闭。',
      consent,
      async () => {
        if (notes) throw Error('SESSION_EXISTS')
        const job = new LessonNotes(await browser.current())
        const status = await job.read()
        notes = job
        schedule(job)
        return status
      },
    ),
    tool(
      'lesson_status',
      '查询采样状态、播放进度和最近一条字幕。',
      empty,
      async () => active().status(),
    ),
    tool(
      'lesson_resume',
      '原会话直接恢复。跨进程时由教师确认同一课时并手动定位进度，提供已导出 JSON 的 snapshotId 和 sameLessonConfirmed=true。',
      consent.extend({
        snapshotId: z.uuid().optional(),
        sameLessonConfirmed: z.literal(true).optional(),
      }),
      async ({ snapshotId, sameLessonConfirmed }) => {
        if (snapshotId) {
          if (!sameLessonConfirmed) throw Error('INVALID_INPUT')
          if (notes) throw Error('SESSION_EXISTS')
          const data = await files.load(snapshotId)
          const job = LessonNotes.restore(await browser.current(), data)
          const status = await job.read()
          notes = job
          schedule(job)
          return status
        }
        const job = active()
        if (job.running) return job.status()
        const status = await job.read()
        schedule(job)
        return status
      },
    ),
    tool(
      'lesson_export',
      '导出本机 JSON 和分页字幕证据，每页最多 20 条。按 nextOffset 继续读取。',
      z.strictObject({ offset: z.number().int().min(0).max(14400).optional() }),
      async ({ offset = 0 }) => {
        const report = active().report()
        const entries = report.segments.flatMap((s) => s.entries)
        const page = entries.slice(offset, offset + 20)
        const path =
          offset === 0 ? await save(JSON.stringify(report, null, 2)) : undefined
        return {
          note: report.note,
          state: report.state,
          gapCount: report.gaps.length,
          gaps: report.gaps.slice(0, 20),
          entries: page,
          nextOffset:
            offset + page.length < entries.length ? offset + page.length : null,
          ...(path
            ? {
                path,
                snapshotId: path
                  .split(/[\\/]/)
                  .at(-1)
                  ?.replace(/\.json$/, ''),
              }
            : {}),
        }
      },
    ),
    tool(
      'slides_export',
      '本机生成可编辑 PPTX 与演讲备注，自动分页，返回 deckId。',
      deckSchema,
      async (input) => files.exportDeck(plan(input)),
    ),
    tool(
      'kit_export',
      '整套备课 ZIP，含课件、教案、讲稿、板书、练习、分层作业、答案。仅在提供实录证据时附分析。',
      kitSchema,
      async (input) => files.exportDeck(plan(input)),
    ),
    tool(
      'slide_update',
      '按 deckId 与从 1 开始的实际页码修改指定页，生成新版本。插图传 null 可移除。',
      updateSchema,
      async (args) => revise(files, args),
    ),
    tool(
      'document_export',
      '本机生成可编辑 Word 教案、课堂报告、逐字稿或作业。传入脱敏的标题和章节，学生卷与答案分别生成。无需打开浏览器。',
      documentSchema,
      async (data) => ({
        path: await files.word(data),
        sections: data.sections.length,
      }),
    ),
    tool(
      'platform_close',
      '关闭专用浏览器并清除内存记录。需要保留时请先导出。',
      empty,
      async () => {
        clearTimeout(timer)
        notes = undefined
        await browser.close()
        return { closed: true }
      },
    ),
  ]
  return tools
}
