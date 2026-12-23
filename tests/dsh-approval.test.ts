import { test, expect } from 'vitest'
import { paidImageOperation } from '@metaontic/media-tools'
import { createToolApprovalListener } from '../apps/dsh/src/adapters/approval'

test('付费图片工具判定覆盖生成、改图和两阶段任务', () => {
  expect(paidImageOperation('image_generate', { prompt: '猫' })).toBe(
    'generate',
  )
  expect(paidImageOperation('image_edit', { prompt: '换背景' })).toBe('edit')
  expect(paidImageOperation('image_edit', { mode: 'edit' })).toBe('edit')
  expect(paidImageOperation('image_edit', { mode: 'resize' })).toBeUndefined()
  expect(paidImageOperation('image_edit', { mode: 'compress' })).toBeUndefined()
  expect(paidImageOperation('image_edit', { maxBytes: 100000 })).toBeUndefined()
  expect(paidImageOperation('image_task_submit', { stage: 'preview' })).toBe(
    'preview',
  )
  expect(paidImageOperation('image_task_submit', { stage: 'final' })).toBe(
    'final',
  )
  for (const name of [
    'image_task_get',
    'image_inspect',
    'article_compose',
    'media_health_check',
    'asset_get',
  ])
    expect(paidImageOperation(name, {})).toBeUndefined()
  expect(paidImageOperation('image_generate', null)).toBeUndefined()
})

test('DSH 审批监听在放行后对付费图片调用返回 ask', async () => {
  const listener = createToolApprovalListener()
  const allow = async () => ({ kind: 'allow' as const })
  const preview = await listener(
    {
      name: 'image_task_submit',
      arguments: { stage: 'preview' },
      agent: {},
    },
    allow,
  )
  expect(preview).toMatchObject({ kind: 'ask' })
  expect(preview).toHaveProperty(
    'displayReason.zh',
    expect.stringContaining('预览'),
  )
  const final = await listener(
    {
      name: 'image_task_submit',
      arguments: { stage: 'final' },
      agent: {},
    },
    allow,
  )
  expect(final).toHaveProperty(
    'displayReason.zh',
    expect.stringContaining('2K'),
  )
  expect(
    await listener(
      { name: 'image_edit', arguments: { mode: 'resize' }, agent: {} },
      allow,
    ),
  ).toEqual({ kind: 'allow' })
  expect(
    await listener(
      { name: 'image_task_get', arguments: { taskId: 'x' }, agent: {} },
      allow,
    ),
  ).toEqual({ kind: 'allow' })
})

test('DSH 审批监听不覆盖既有拒绝、取消、审批或缺少 Agent 的调用', async () => {
  const listener = createToolApprovalListener()
  const exec = {
    name: 'image_generate',
    arguments: { prompt: '猫' },
    agent: {},
  }
  expect(
    await listener(exec, async () => ({ kind: 'deny', reason: 'policy' })),
  ).toEqual({ kind: 'deny', reason: 'policy' })
  expect(await listener(exec, async () => ({ kind: 'cancel' }))).toEqual({
    kind: 'cancel',
  })
  expect(
    await listener(exec, async () => ({ kind: 'ask', reason: 'auto' })),
  ).toEqual({ kind: 'ask', reason: 'auto' })
  expect(
    await listener({ ...exec, agent: undefined }, async () => ({
      kind: 'allow',
    })),
  ).toEqual({ kind: 'allow' })
})
