import { describeTools, type ToolRegistry } from '@metaontic/media-tools'
import type { ToolResult } from '@metaontic/media-contracts'

function withoutLocalImagePaths(result: ToolResult): ToolResult {
  const copy = JSON.parse(JSON.stringify(result)) as ToolResult
  if (copy.success && copy.data && typeof copy.data === 'object') {
    const images = (copy.data as { images?: Array<Record<string, unknown>> })
      .images
    if (images) for (const image of images) delete image.path
  }
  return copy
}

export function toolAdapter(tools: ToolRegistry) {
  return {
    list: () =>
      describeTools(tools).map(({ name, description, schema }) => ({
        name,
        description,
        inputSchema: { ...schema, type: 'object' as const },
      })),
    async call(name: string, args: unknown) {
      const result = await tools.execute(name, args)
      if (!result.success && result.error.code === 'CONFIG_MISSING')
        result.error.message =
          '请在连接器凭证表单配置密钥，不要发送到聊天窗口。'
      const safeResult = withoutLocalImagePaths(result)
      return {
        isError: !safeResult.success,
        structuredContent: { ...safeResult },
        content: [{ type: 'text' as const, text: JSON.stringify(safeResult) }],
      }
    },
  }
}
