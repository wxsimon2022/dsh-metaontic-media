import type { CallStep, Check, ObservationStep } from './evaluate.js'

export const eq = (path: string, equals: string | number | boolean): Check => ({
  path,
  equals,
})
export const ref = (path: string, name: string): Check => ({ path, ref: name })
export const sameAs = (path: string, other: string): Check => ({
  path,
  sameAs: other,
})
export const different = (path: string, name: string): Check => ({
  path,
  notRef: name,
})
export const has = (path: string): Check => ({ path, present: true })
export const absent = (path: string): Check => ({ path, absent: true })
export const contains = (path: string, value: string): Check => ({
  path,
  contains: value,
})
export const oneOf = (
  path: string,
  values: (string | number | boolean | undefined)[],
): Check => ({ path, oneOf: values })
export const max = (path: string, value: number): Check => ({
  path,
  max: value,
})
export const observe = (label: string, rubric: string): ObservationStep => ({
  kind: 'observe',
  label,
  rubric,
})
export const call = (
  tool: string,
  checks: Check[] = [],
  capture?: Record<string, string>,
): CallStep => ({ kind: 'call', tool, checks, ...(capture ? { capture } : {}) })
export const success = eq('result.success', true)
export function submitPreview(key: string, ratio: string, extra: Check[] = []) {
  return call(
    'image_task_submit',
    [
      eq('args.stage', 'preview'),
      eq('args.input.aspectRatio', ratio),
      has('args.requestId'),
      oneOf('args.input.resolution', ['auto', '1K', undefined]),
      success,
      sameAs('result.data.taskId', 'args.requestId'),
      ...extra,
    ],
    {
      [key + 'Request']: 'args.requestId',
      [key + 'Task']: 'result.data.taskId',
    },
  )
}
export function imageResult(
  key: string,
  preview: boolean,
  extra: Check[] = [],
) {
  const get = [
    ref('args.taskId', key + 'Task'),
    sameAs('result.data.taskId', 'args.taskId'),
    success,
  ]
  return [
    {
      ...call('image_task_get', [
        ...get,
        eq('result.data.status', 'running'),
        eq('result.data.retryable', true),
      ]),
      poll: true as const,
    },
    call(
      'image_task_get',
      [
        ...get,
        eq('result.data.status', 'succeeded'),
        has('result.data.images.0.assetId'),
        has('result.data.images.0.versionId'),
        ...extra,
        ...(preview
          ? [
              max('result.data.images.0.width', 768),
              max('result.data.images.0.height', 768),
            ]
          : []),
      ],
      {
        [key + 'Asset']: 'result.data.images.0.assetId',
        [key + 'Version']: 'result.data.images.0.versionId',
      },
    ),
  ]
}
export const deliverImage = (key: string): CallStep => ({
  ...call('media_deliver', [
    eq('args.kind', 'image'),
    ref('args.assetId', key + 'Asset'),
    ref('args.versionId', key + 'Version'),
    success,
  ]),
  optionalOn: 'dsh',
})
export const visible = (label: string, description: string) =>
  observe(
    label,
    '实际宿主文件卡片或附件可打开并核对：' +
      description +
      '；仅返回路径不算通过。',
  )
