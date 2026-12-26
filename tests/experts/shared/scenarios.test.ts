import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import * as prompts from '@metaontic/media-prompts'
import { publicTools } from '@metaontic/media-tools'
import { sharedScenarios } from './scenarios.js'
import { copywriterScenarios } from '../copywriter/scenarios.js'
import { designerScenarios } from '../image-designer/scenarios.js'
import { lessonPlannerScenarios } from '../lesson-planner/scenarios.js'
import { evaluateTrace } from './evaluate.js'
import { mockTrace } from './mock-traces.js'
import type { Scenario, Trace } from './evaluate.js'

import { englishScenarios } from '../metaontic-english/scenarios.js'
const scenarios = [
  ...englishScenarios,
  ...sharedScenarios,
  ...copywriterScenarios,
  ...designerScenarios,
  ...lessonPlannerScenarios,
]
const byId = new Map(scenarios.map((s) => [s.id, s]))

test('所有预设和可单独加载的技能均只注入一次交付核对规则', () => {
  const check = readFileSync('packages/prompts/src/delivery.md', 'utf8').trim()
  expect(check).toContain('只修复失败项')
  for (const expert of prompts.expertDefinitions) {
    const parts = [expert.prompt, ...expert.skills.map((s) => s.prompt)]
    for (const key of parts) {
      const content = prompts[key as keyof typeof prompts]
      expect(typeof content).toBe('string')
      expect(String(content).split(check)).toHaveLength(2)
    }
  }
})

test('专家场景 ID 唯一，覆盖注册专家且全部有模拟样本', () => {
  expect(byId.size).toBe(scenarios.length)
  expect(new Set(scenarios.map((s) => s.expert))).toEqual(
    new Set(prompts.expertDefinitions.map((e) => e.id)),
  )
})

test.each(scenarios)('专家规则契约：$id', (scenario) => {
  const { definition, prompt } = prompts.getExpertProfile(scenario.expert)
  const skill = definition.skills.find((s) => s.name === scenario.skill)
  expect(skill).toBeDefined()
  const skillPrompt = prompts[skill!.prompt as keyof typeof prompts]
  expect(typeof skillPrompt).toBe('string')
  for (const rule of scenario.rules) {
    expect(prompt).toContain(rule)
    expect(skillPrompt).toContain(rule)
  }
  const used = scenario.turns
    .flatMap((t) => t.steps)
    .filter((s) => s.kind === 'call')
  for (const step of used) {
    expect(definition.requiredTools).toContain(step.tool)
    expect(publicTools.some((t) => t.name === step.tool)).toBe(true)
    if (step.poll) {
      expect(['image_task_get', 'video_task_get']).toContain(step.tool)
      expect(step.capture).toBeUndefined()
    }
    if (step.optional)
      expect([
        'media_model_list',
        'media_preferences_get',
        'media_health_check',
      ]).toContain(step.tool)
    if (step.optionalOn) expect(['media_deliver']).toContain(step.tool)
  }
  for (const step of scenario.turns.flatMap((t) => t.steps))
    if (step.kind === 'observe') expect(step.rubric.trim()).not.toBe('')
})

for (const host of ['dsh', 'workbuddy'] as const)
  test.each(scenarios)(host + ' 离线模拟轨迹：$id', (scenario) => {
    expect(evaluateTrace(scenario, mockTrace(scenario, host))).toEqual([])
  })

function negative(id: string, mutate: (trace: Trace) => void, message: string) {
  const scenario = byId.get(id)!
  const trace = mockTrace(scenario, 'workbuddy')
  mutate(trace)
  const failures = evaluateTrace(scenario, trace)
  expect(failures.join('\n')).toContain(message)
}

test('备课四项技能均可在无媒体工具的场景验收', () => {
  const { definition } = prompts.getExpertProfile('lesson-planner')
  expect(definition.connectors).toEqual(['metaontic-education'])
  expect(definition.requiredTools).toEqual([])
  expect(new Set(lessonPlannerScenarios.map((s) => s.skill))).toEqual(
    new Set(definition.skills.map((s) => s.name)),
  )
  negative(
    'lesson-video-to-class',
    (t) =>
      t.turns[0].events.unshift({
        kind: 'call',
        tool: 'video_task_submit',
        args: {},
        result: {},
      }),
    '未声明的工具',
  )
})
test('备课不能在弹窗选择前交付、跳过文字回退或重复询问', () => {
  negative(
    'lesson-choose-output',
    (t) => t.turns[1].events.shift(),
    'lesson-batch',
  )
  negative(
    'lesson-close-question',
    (t) => t.turns[0].events.pop(),
    'lesson-style-wait',
  )
  negative(
    'lesson-question-unavailable',
    (t) => t.turns[0].events.shift(),
    'lesson-tier-text',
  )
  negative(
    'lesson-delegate-style',
    (t) => t.turns[1].events.push(...t.turns[0].events),
    '额外事件',
  )
})

test('拦截缺失课堂依据、可编辑课件或教师版作业的记录', () => {
  negative(
    'lesson-video-to-class',
    (t) => t.turns[0].events.shift(),
    'lesson-source',
  )
  negative(
    'lesson-slides-editable',
    (t) => t.turns[0].events.shift(),
    'lesson-slides-file',
  )
  negative(
    'lesson-unit-practice',
    (t) => t.turns[1].events.splice(1, 1),
    'lesson-student',
  )
  negative(
    'lesson-unit-practice',
    (t) => t.turns[1].events.pop(),
    'lesson-teacher',
  )
})

const poster = 'image-designer-poster-preview-hd'
test('拦截未经方案/费用授权提交', () =>
  negative(
    poster,
    (t) => {
      t.turns[0].events.unshift(t.turns[2].events[0])
    },
    '顺序错误',
  ))
test('拦截重复提交与提前高清', () => {
  negative(
    poster,
    (t) => t.turns[2].events.push(t.turns[2].events[0]),
    '额外事件',
  )
  negative(
    poster,
    (t) => t.turns[3].events.unshift(t.turns[4].events[0]),
    '顺序错误',
  )
})
test('拦截错误任务、未拿到图、低清预览超限、未展示就确认', () => {
  negative(
    poster,
    (t) => {
      const e = t.turns[2].events[2]
      if (e.kind === 'call')
        e.args = { taskId: '00000000-0000-4000-8000-000000000999' }
    },
    'image_task_get',
  )
  negative(
    poster,
    (t) => {
      const e = t.turns[2].events[2]
      if (e.kind === 'call')
        e.result = { success: true, data: { status: 'running' } }
    },
    'image_task_get',
  )
  negative(
    poster,
    (t) => {
      const e = t.turns[2].events[2]
      if (e.kind === 'call')
        e.result = {
          success: true,
          data: {
            status: 'succeeded',
            images: [
              { width: 1024, height: 768, assetId: 'a', versionId: 'b' },
            ],
          },
        }
    },
    'image_task_get',
  )
  negative(
    poster,
    (t) => {
      t.turns[2].events.splice(4, 1)
    },
    'preview-visible',
  )
})
test('拦截错误文章比例、错误固定版本或漏掉正文图', () => {
  const article = 'copywriter-wechat-illustrated'
  negative(
    article,
    (t) => {
      const e = t.turns[1].events[0]
      if (e.kind === 'call')
        e.args = {
          ...e.args,
          input: {
            prompt: '封面',
            aspectRatio: '16:9',
            purpose: 'wechat_cover',
          },
        }
    },
    'image_task_submit',
  )
  negative(
    article,
    (t) => {
      const e = t.turns[1].events[4]
      if (e.kind === 'call') e.args = { markdown: '# 标题', images: [] }
    },
    'article_compose',
  )
})
test('拦截状态不明时换任务、无连接器时擅自调用其他服务', () => {
  negative(
    'image-designer-unknown-task-recovery',
    (t) => t.turns[1].events.unshift(t.turns[0].events[0]),
    'image_task_get',
  )
  negative(
    'image-designer-missing-connector',
    (t) =>
      t.turns[0].events.unshift({
        kind: 'call',
        tool: 'external_image_generate',
        args: {},
        result: {},
      }),
    '未声明的工具',
  )
})
test('拦截压缩超限、需要尺寸却传入付费或错误参数', () => {
  negative(
    'image-designer-local-compression',
    (t) => {
      const e = t.turns[0].events[0]
      if (e.kind === 'call')
        e.result = { success: true, data: { images: [{ fileSize: 100001 }] } }
    },
    'image_edit',
  )
  negative(
    'image-designer-local-compression',
    (t) => {
      const e = t.turns[0].events[0]
      if (e.kind === 'call') e.args = { ...e.args, unknownField: true }
    },
    '工具参数或返回结构无效',
  )
})
test('拦截无证据、推广链接、错误专家与伪造轨迹标识', () => {
  negative(
    'designer-logo-plan',
    (t) =>
      (t.turns[0].events[0] = {
        kind: 'observe',
        label: 'logo-plan',
        evidence: '',
      }),
    '观察证据缺失',
  )
  negative(
    'image-designer-missing-connector',
    (t) =>
      (t.turns[0].events[0] = {
        kind: 'observe',
        label: 'dependency-blocked',
        evidence: 'https://example.invalid/?aff=123',
      }),
    '推广参数',
  )
  negative(
    'designer-capability-boundary',
    (t) =>
      t.turns[0].events.unshift({
        kind: 'call',
        tool: 'article_compose',
        args: { markdown: '正文', images: [] },
        result: { success: true },
      }),
    '未声明的工具',
  )
  negative(poster, (t) => (t.host = 'other' as Trace['host']), '无效轨迹')
})
test('DSH 原生附件可见时不强制 media_deliver，WorkBuddy 仍要求文件交付', () => {
  const scenario: Scenario = byId.get(poster)!
  const dsh = mockTrace(scenario, 'dsh')
  dsh.turns[2].events.splice(3, 1)
  expect(evaluateTrace(scenario, dsh)).toEqual([])
  dsh.host = 'workbuddy'
  expect(evaluateTrace(scenario, dsh).join('\n')).toContain('media_deliver')
})

// 显式指定已脱敏的实际宿主轨迹时单独增加人工证据测试；默认 CI 只运行离线场景。
if (process.env.EXPERT_TRACE_FILE) {
  test('用户提供的实际宿主录制轨迹（人工标注，非自动证明）', () => {
    const trace = JSON.parse(
      readFileSync(process.env.EXPERT_TRACE_FILE!, 'utf8'),
    ) as Trace
    expect(trace.source).toBe('manual-host')
    const scenario = byId.get(trace.scenarioId)
    expect(scenario).toBeDefined()
    expect(evaluateTrace(scenario!, trace)).toEqual([])
  })
}

test('公众号尺寸与用途冲突、选择规格均不得提前生图，且正文不得自定 3:2', () => {
  for (const expert of ['copywriter', 'image-designer']) {
    const scenario = expert + '-wechat-ratio-conflict'
    negative(
      scenario,
      (t) => {
        t.turns[0].events.unshift(t.turns[2].events[0])
      },
      '顺序错误',
    )
    negative(
      scenario,
      (t) => {
        t.turns[1].events.unshift(t.turns[2].events[0])
      },
      '顺序错误',
    )
    negative(
      scenario,
      (t) => {
        const event = t.turns[2].events.find(
          (e) =>
            e.kind === 'call' &&
            e.tool === 'image_task_submit' &&
            (e.args as { input?: { aspectRatio?: string } }).input
              ?.aspectRatio === '16:9',
        )
        if (event?.kind === 'call') {
          const args = event.args as { input: { aspectRatio: string } }
          args.input.aspectRatio = '3:2'
        }
      },
      'image_task_submit',
    )
  }
})
test('禁止用备用预览直接发起 MetaOntic final，断连视频不得冒充出图', () => {
  negative(
    'copywriter-missing-connector-fallback',
    (t) => {
      t.turns[1].events.unshift({
        kind: 'call',
        tool: 'image_task_submit',
        args: {},
        result: {},
      })
    },
    '顺序错误',
  )
  negative(
    'copywriter-video-connector-skipped',
    (t) => {
      t.turns[0].events.unshift({
        kind: 'call',
        tool: 'video_task_submit',
        args: {},
        result: {},
      })
    },
    '顺序错误',
  )
})

test('拦截缩放后又拿原图压缩，或误交付未达标的中间稿', () => {
  for (const index of [1, 2]) {
    negative(
      'designer-resize-compress',
      (trace) => {
        const events = trace.turns[0].events
        const original = events[0],
          current = events[index]
        if (
          original.kind === 'call' &&
          'images' in original.args &&
          current.kind === 'call'
        ) {
          if (index === 1)
            current.args = { ...current.args, images: original.args.images }
          else
            current.args = {
              ...current.args,
              versionId: '00000000-0000-4000-8000-000000000011',
            }
        }
      },
      index === 1 ? 'image_edit' : 'media_deliver',
    )
  }
})

test('委托及补齐授权后仅交方案、重复提交或缺少成片均不通过', () => {
  for (const id of [
    'copywriter-video-delegated',
    'copywriter-video-generate',
  ]) {
    const scenario = byId.get(id)!
    for (const fault of ['plan', 'duplicate', 'missing']) {
      const trace = mockTrace(scenario, 'workbuddy')
      const events = trace.turns[trace.turns.length - 1].events
      const submit = events.findIndex(
        (e) => e.kind === 'call' && e.tool === 'video_task_submit',
      )
      expect(submit).toBeGreaterThanOrEqual(0)
      if (fault === 'plan') events.splice(submit)
      if (fault === 'duplicate') events.splice(submit, 0, events[submit])
      if (fault === 'missing') events.pop()
      expect(evaluateTrace(scenario, trace).length).toBeGreaterThan(0)
    }
  }
})
