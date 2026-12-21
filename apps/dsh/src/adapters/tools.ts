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
        parameters: schema,
        host: 'independent' as const,
        output: {
          schema: { type: 'object' },
          render(_args: unknown, value: ToolResult) {
            return [
              {
                type: 'text',
                text: JSON.stringify(withoutLocalImagePaths(value)),
              },
            ]
          },
        },
        async execute(args: unknown) {
          const result = await tools.execute(name, args)
          if (!result.success && result.error.code === 'CONFIG_MISSING')
            result.error.message =
              '请在插件设置中配置共用或独立图片密钥，不要发送到聊天窗口。'
          return withoutLocalImagePaths(result)
        },
      })),
  }
}
export type NativeTool = ReturnType<
  ReturnType<typeof toolAdapter>['list']
>[number]
