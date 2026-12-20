import { describeTools, type ToolRegistry } from '@metaontic/media-tools'
import type { ToolResult } from '@metaontic/media-contracts'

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
            return [{ type: 'text', text: JSON.stringify(value) }]
          },
        },
        execute: (args: unknown) => tools.execute(name, args),
      })),
  }
}
export type NativeTool = ReturnType<
  ReturnType<typeof toolAdapter>['list']
>[number]
