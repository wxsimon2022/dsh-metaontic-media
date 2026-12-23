export type PaidImageOperation = 'generate' | 'edit' | 'preview' | 'final'

/**
 * 判断图片工具调用是否可能产生模型费用，供宿主在执行前请求用户确认。
 * 本地缩放、压缩、查询和排版不返回操作类型。
 */
export function paidImageOperation(
  name: string,
  input: unknown,
): PaidImageOperation | undefined {
  if (!input || typeof input !== 'object' || Array.isArray(input))
    return undefined
  const args = input as Record<string, unknown>
  if (name === 'image_generate') return 'generate'
  if (name === 'image_edit') {
    const mode =
      args.mode === undefined && args.maxBytes !== undefined
        ? 'compress'
        : args.mode
    return mode === 'resize' || mode === 'compress' ? undefined : 'edit'
  }
  if (name === 'image_task_submit')
    return args.stage === 'final' ? 'final' : 'preview'
  return undefined
}
