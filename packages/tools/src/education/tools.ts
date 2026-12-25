import { z } from 'zod/v4'
import { LessonNotes, type Classroom } from './lesson.js'

export function educationTools(
  browser: Classroom,
  save: (json: string) => Promise<string>,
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
      'platform_open',
      '在专用 Chrome 打开外研小学英语分类或指定课程，教师自行登录。',
      z.strictObject({ url: z.string().max(512).optional() }),
      async ({ url }) => {
        if (notes?.running) throw Error('请先暂停')
        return { url: await browser.open(url) }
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
        if (notes) throw Error('已有记录，请续用或关闭')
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
      '在本会话原播放器恢复播放后继续采样。不会自动跳转。',
      consent,
      async () => {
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
        return {
          note: report.note,
          state: report.state,
          gapCount: report.gaps.length,
          gaps: report.gaps.slice(0, 20),
          entries: page,
          nextOffset:
            offset + page.length < entries.length ? offset + page.length : null,
          ...(offset === 0
            ? { path: await save(JSON.stringify(report, null, 2)) }
            : {}),
        }
      },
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
