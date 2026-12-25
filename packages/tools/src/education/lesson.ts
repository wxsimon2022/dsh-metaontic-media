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
export interface Classroom {
  check(): Promise<{ ready: boolean }>
  open(url?: string): Promise<string>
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
      throw Error('课时已变更')
    if (r.seconds < this.last) throw Error('请回到上次进度或新建记录')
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
