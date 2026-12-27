import { z } from 'zod/v4'

const text = (limit: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(limit)
    .refine((v) =>
      Array.from(v).every(
        (c) =>
          c === '\n' ||
          c === '\r' ||
          (c.codePointAt(0)! >= 32 && !/[\uFFFE\uFFFF]/u.test(c)),
      ),
    )
const label = (limit: number) => text(limit).refine((v) => !/[\r\n]/.test(v))
const slide = z.strictObject({
  heading: label(28),
  screen: text(1800),
  notes: text(4000),
  activity: text(800),
  minutes: z.number().int().min(1).max(180),
  illustration: z
    .string()
    .max(1400000)
    .regex(/^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+\/]+={0,2}$/)
    .optional()
    .describe('获准使用的 PNG 数据，不接受路径或网址'),
})
const task = z.strictObject({ question: text(2000), answer: text(3000) })
const tasks = z.array(task).min(1).max(20)
const materials = z.strictObject({
  analysis: z
    .strictObject({ evidence: text(5000), findings: text(8000) })
    .optional()
    .describe('仅根据已核实的实录证据填写'),
  board: z.array(label(32)).min(1).max(8),
  practice: tasks,
  homework: z.strictObject({
    basic: tasks,
    application: tasks,
    challenge: tasks,
  }),
})
export const deckSchema = z.strictObject({
  title: label(40),
  grade: label(12),
  subject: label(12),
  goal: text(800),
  style: z
    .enum([
      '简约教学型',
      '精品公开课型',
      '趣味卡通型',
      '国风文化型',
      '科技探索型',
      '学校模板',
    ])
    .optional(),
  school: label(24)
    .optional()
    .describe('学校模板为内置校名页眉版，不能导入外部母版'),
  slides: z.array(slide).min(1).max(80),
})
export const kitSchema = deckSchema.extend({ materials })
const page = slide.extend({ minutes: z.number().int().min(0).max(180) })
const stored = deckSchema.omit({ slides: true }).extend({
  pages: z.array(page).min(1).max(120),
  materials: materials.optional(),
})
export const updateSchema = z.strictObject({
  deckId: z.uuid(),
  page: z.number().int().positive(),
  changes: slide
    .omit({ minutes: true })
    .partial()
    .extend({ illustration: slide.shape.illustration.nullable() })
    .refine((v) => Object.keys(v).length > 0),
})
export type TeachingDeck = z.infer<typeof stored>
export type DeckPage = TeachingDeck['pages'][number]
export interface DeckFiles {
  loadDeck: (id: string) => Promise<unknown>
  exportDeck: (deck: TeachingDeck) => Promise<unknown>
}

function theme(grade: string, subject: string) {
  if (/一|二|三|^[1-3]年|幼/.test(grade) && !/初|高/.test(grade))
    return '趣味卡通型'
  if (/语文|历史|古诗/.test(subject)) return '国风文化型'
  if (/科学|物理|化学|信息/.test(subject)) return '科技探索型'
  if (/英语|外语/.test(subject)) return '精品公开课型'
  return '简约教学型'
}

// 按最宽字形保守估计投影行宽。单页修改时沿用相同容量，禁止隐式改变后续页码。
function rows(p: Pick<DeckPage, 'screen' | 'illustration'>) {
  const width = p.illustration ? 15 : 26
  return p.screen.split(/\r\n?|\n/).flatMap((line) => {
    const lines: string[] = []
    let row = ''
    for (const token of line.match(/[a-zA-Z0-9]+|./gu) ?? []) {
      if (row && Array.from(row + token).length > width) {
        lines.push(row)
        row = ''
      }
      for (const ch of token) {
        if (Array.from(row).length === width) {
          lines.push(row)
          row = ''
        }
        row += ch
      }
    }
    return [...lines, row]
  })
}
function check(deck: TeachingDeck) {
  if (deck.pages.length > 120 || JSON.stringify(deck).length > 8000000)
    throw Error('DECK_LIMIT')
  if (deck.style === '学校模板' && !deck.school) throw Error('INVALID_INPUT')
  return deck
}
// 自动续页共享原活动的时间，提示教师回看起始页的完整讲稿。
function continuationNotes(first: number, heading: string) {
  return (
    '继续“' +
    heading +
    '”。沿用 P' +
    first +
    ' 的讲稿与活动要求，本页不另计时。'
  )
}
export function plan(
  input: z.infer<typeof deckSchema> & { materials?: TeachingDeck['materials'] },
) {
  const { slides, ...meta } = input
  const pages: DeckPage[] = []
  for (const s of slides) {
    const first = pages.length + 1
    const lines = rows(s)
    for (let i = 0; i < lines.length; i += 6) {
      const screen = lines
        .slice(i, i + 6)
        .join('\n')
        .trim()
      if (!screen) continue
      const continuation =
        pages.length > 0 &&
        i > 0 &&
        lines.slice(0, i).some((line) => line.trim())
      pages.push({
        ...s,
        screen,
        ...(continuation
          ? { minutes: 0, notes: continuationNotes(first, s.heading) }
          : {}),
      })
    }
  }
  return check({
    ...meta,
    style: meta.style ?? theme(meta.grade, meta.subject),
    pages,
  })
}
export async function revise(
  files: DeckFiles,
  args: z.infer<typeof updateSchema>,
) {
  const parsed = stored.safeParse(await files.loadDeck(args.deckId))
  if (!parsed.success) throw Error('INVALID_DECK')
  const deck = parsed.data
  const old = deck.pages[args.page - 1]
  if (!old) throw Error('INVALID_DECK')
  const updated = {
    ...old,
    ...args.changes,
    illustration:
      args.changes.illustration === null
        ? undefined
        : (args.changes.illustration ?? old.illustration),
  }
  const lines = rows(updated)
  if (lines.length > 6) throw Error('DECK_LIMIT')
  // 仅刷新仍使用自动提示的续页，保留教师手写备注。
  if (!old.minutes && args.changes.heading && !args.changes.notes) {
    let first = args.page - 1
    while (first > 0 && !deck.pages[first].minutes) first--
    if (old.notes === continuationNotes(first + 1, old.heading))
      updated.notes = continuationNotes(first + 1, updated.heading)
  }
  deck.pages[args.page - 1] = { ...updated, screen: lines.join('\n') }
  return files.exportDeck(check(deck))
}

export function documents(deck: TeachingDeck) {
  const m = deck.materials!
  let elapsed = 0
  const timeline = deck.pages.map((p) => {
    if (!p.minutes) return '接上页'
    const start = elapsed
    elapsed += p.minutes
    return '第 ' + start + '–' + elapsed + ' 分钟'
  })
  const headings = deck.pages.map(
    (p, i) =>
      'P' +
      (i + 1) +
      ' · ' +
      p.heading +
      ' · ' +
      (p.minutes ? p.minutes + ' 分钟' : '接上页'),
  )
  const answers: { heading: string; body: string }[] = []
  function sheet(heading: string, items: z.infer<typeof tasks>) {
    answers.push({
      heading,
      body: items.map((t, i) => i + 1 + '. ' + t.answer).join('\n'),
    })
    return {
      heading,
      body: items.map((t, i) => i + 1 + '. ' + t.question).join('\n\n'),
    }
  }
  return [
    ...(m.analysis
      ? [
          {
            name: '公开课分析报告',
            sections: [
              { heading: '课堂证据', body: m.analysis.evidence },
              { heading: '分析与迁移', body: m.analysis.findings },
            ],
          },
        ]
      : []),
    {
      name: '教学设计',
      sections: [
        {
          heading:
            deck.grade +
            ' · ' +
            deck.subject +
            ' · ' +
            deck.pages.reduce((n, p) => n + p.minutes, 0) +
            ' 分钟',
          body: '学习目标\n' + deck.goal,
        },
        {
          heading: '课堂流程',
          body: deck.pages
            .map((p, i) => timeline[i] + ' · P' + (i + 1) + ' · ' + p.heading)
            .join('\n'),
        },
        ...deck.pages.map((p, i) => ({
          heading: headings[i],
          body:
            '课堂活动\n' +
            p.activity +
            '\n投影内容\n' +
            p.screen +
            '\n教师提示\n' +
            p.notes,
        })),
        { heading: '板书设计', body: m.board.join('\n') },
      ],
    },
    {
      name: '教师授课逐字稿',
      sections: deck.pages.map((p, i) => ({
        heading: headings[i],
        body: p.notes,
      })),
    },
    { name: '课堂练习', sections: [sheet('课堂练习', m.practice)] },
    {
      name: '分层课后作业',
      sections: [
        sheet('基础巩固', m.homework.basic),
        sheet('综合应用', m.homework.application),
        sheet('拓展挑战', m.homework.challenge),
      ],
    },
    { name: '教师参考答案', sections: answers },
  ]
}
