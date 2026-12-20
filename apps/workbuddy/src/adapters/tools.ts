import { describeTools, type ToolRegistry } from '@metaontic/media-tools'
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
      return {
        isError: !result.success,
        structuredContent: { ...result },
        content: [{ type: 'text' as const, text: JSON.stringify(result) }],
      }
    },
  }
}
