import { z } from 'zod/v4'
const time = z.number().nonnegative()
const snapshot = z.object({
  url: z.string().max(512),
  duration: time.positive(),
  seconds: time,
  samples: z.number().int().min(1).max(14399),
  entries: z.number().int().nonnegative(),
  state: z.enum(['running', 'paused', 'interrupted']),
  gaps: z.array(z.object({ from: time, to: time })).max(14401),
  segments: z
    .array(
      z.object({
        entries: z.array(
          z.object({ at: time, text: z.string().min(1).max(500) }),
        ),
      }),
    )
    .max(14400),
})

export interface Reading {
  seconds: number
  duration: number
  paused: boolean
  ended: boolean
  visibleTrack?: boolean
  captions: string[]
}
export interface Lesson {
  url: string
  sample(): Promise<Reading>
  screenshot(): Promise<string>
}
interface LoginStatus {
  state:
    'closed' | 'unknown' | 'login_required' | 'reauth_required' | 'signed_in'
  rememberLogin: boolean
}
export interface Classroom {
  loginStatus(): Promise<LoginStatus>
  loginOpen(rememberLogin?: boolean): Promise<LoginStatus>
  loginClear(): Promise<{ cleared: boolean }>
  selectLesson(url: string): Promise<{ url: string }>
  check(): Promise<{ ready: boolean }>
  open(url?: string, rememberLogin?: boolean): Promise<string>
  search(keyword: string): Promise<{ title: string; url: string }[]>
  detail(): Promise<{
    title: string
    url: string
    lessons: { title: string; url: string }[]
  }>
  current(): Promise<Lesson>
  close(): Promise<void>
}

// 只记录实际观察点，跳播或丢失字幕时不插值，也不持久化截图。
export class LessonNotes {
  private rows: { at: number; text: string }[] = []
  private last = -1
  private gapStart: number | undefined
  private gaps: { from: number; to: number }[] = []
  private state: 'running' | 'paused' | 'ended' | 'interrupted' | 'limit' =
    'running'
  private duration = 0
  private count = 0
  private silence = 0
  constructor(readonly lesson: Lesson) {}
  static restore(lesson: Lesson, raw: unknown) {
    const parsed = snapshot.safeParse(raw)
    if (!parsed.success) throw Error('INVALID_SNAPSHOT')
    const data = parsed.data
    if (data.url !== lesson.url) throw Error('LESSON_CHANGED')
    const rows = data.segments.flatMap((s) => s.entries)
    if (
      data.seconds > data.duration ||
      rows.length !== data.entries ||
      rows.length > data.samples ||
      rows.some(
        (row, i) => row.at > data.seconds || row.at < (rows[i - 1]?.at ?? 0),
      ) ||
      data.gaps.some(
        (g, i) =>
          g.to > data.duration ||
          g.to < g.from ||
          g.from < (data.gaps[i - 1]?.to ?? 0) ||
          g.from > data.seconds,
      )
    )
      throw Error('INVALID_SNAPSHOT')
    const job = new LessonNotes(lesson)
    job.rows = rows
    job.duration = data.duration
    job.last = data.seconds
    job.count = data.samples
    // 报告末尾包含尚未播放的区间，恢复时只保留已经观察到的缺口。
    job.gaps = data.gaps.filter((g) => g.to <= data.seconds)
    const tail = data.gaps.at(-1)
    if (tail && tail.to > data.seconds) job.gapStart = tail.from
    return job
  }
  get running() {
    return this.state === 'running'
  }
  interrupt() {
    if (this.running) this.state = 'interrupted'
  }
  async read() {
    if (this.state === 'limit' || this.state === 'ended')
      throw Error('请重新开始')
    const r = await this.lesson.sample()
    if (
      !Number.isFinite(r.seconds) ||
      !Number.isFinite(r.duration) ||
      r.duration <= 0 ||
      r.seconds < 0 ||
      r.seconds > r.duration
    )
      throw Error('不可用的时间轴')
    if (this.duration && Math.abs(r.duration - this.duration) > 1)
      throw Error('LESSON_CHANGED')
    if (r.seconds < this.last) throw Error('BEFORE_CHECKPOINT')
    this.duration = r.duration
    if (r.seconds - Math.max(0, this.last) > 3)
      this.gapStart ??= Math.max(0, this.last)
    const text = r.captions.join(' ').trim().slice(0, 500)
    this.silence = text ? 0 : this.silence + 1
    if (!text) this.gapStart ??= r.seconds
    else {
      const gap = this.gapStart
      if (gap !== undefined) {
        if (r.seconds > gap) this.gaps.push({ from: gap, to: r.seconds })
        this.gapStart = undefined
      }
      if (gap !== undefined || this.rows.at(-1)?.text !== text)
        this.rows.push({ at: r.seconds, text })
    }
    this.last = r.seconds
    this.count++
    this.state = r.ended
      ? 'ended'
      : this.count >= 14400
        ? 'limit'
        : r.paused || this.silence >= 15
          ? 'paused'
          : 'running'
    return this.status()
  }
  status() {
    return {
      url: this.lesson.url,
      state: this.state,
      seconds: this.last,
      duration: this.duration,
      samples: this.count,
      playbackPercent: Math.floor((100 * this.last) / this.duration),
      remainingMediaSeconds: Math.ceil(this.duration - this.last),
      warning: this.silence >= 15 ? 'NO_CAPTIONS' : undefined,
      entries: this.rows.length,
      latest: this.rows.at(-1),
      missingNow: this.gapStart !== undefined,
    }
  }
  report() {
    const segments = new Map<number, typeof this.rows>()
    for (const row of this.rows) {
      const start = Math.floor(row.at / 60) * 60
      if (!segments.has(start)) segments.set(start, [])
      segments.get(start)!.push(row)
    }
    const gaps = [...this.gaps]
    const from = this.gapStart ?? this.last
    if (from < this.duration) gaps.push({ from, to: this.duration })
    return {
      ...this.status(),
      note: '仅包含播放期间可见的字幕采样，时间为观察点。缺口、无字幕及未播放部分不能推断。提示为关键词匹配，需人工核实。',
      gaps,
      segments: Array.from(segments, ([start, entries]) => ({
        start,
        entries,
        questions: entries.filter((r) => /[?？]/.test(r.text)).map((r) => r.at),
        activities: entries
          .filter((r) =>
            /小组|讨论|练习|跟读|\b(?:pairs|repeat|discuss|practice)\b/i.test(
              r.text,
            ),
          )
          .map((r) => r.at),
      })),
    }
  }
}
