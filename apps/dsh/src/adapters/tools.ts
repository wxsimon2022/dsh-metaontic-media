import {
  describeTools,
  articleDisplayBlocks,
  presentResult,
  type ToolRegistry,
} from '@metaontic/media-tools'
import type { ToolResult } from '@metaontic/media-contracts'

export interface Attachments {
  saveImage(input: {
    data: Uint8Array
    mediaType: string
    name: string
  }): Promise<{ attachmentId: string }>
}
export function toolAdapter(
  tools: ToolRegistry,
  storage: import('@metaontic/media-contracts').StorageProvider,
  attachments?: Attachments,
) {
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
            const payload = value.success
              ? (value.data as {
                  attachment?: unknown
                  attachments?: unknown[]
                })
              : undefined
            const all =
              payload?.attachments ??
              (payload?.attachment ? [payload.attachment] : [])
            const imageBlocks = all.map((attachment) => ({
              type: 'image' as const,
              attachment,
            }))
            return [
              { type: 'text', text: JSON.stringify(value) },
              ...(value.success
                ? (articleDisplayBlocks(value.data, imageBlocks) ?? imageBlocks)
                : imageBlocks),
            ] as const
          },
        },
        async execute(args: unknown) {
          const result = await tools.execute(name, args)
          if (!result.success && result.error.code === 'CONFIG_MISSING')
            result.error.message = name.startsWith('video_')
              ? '请在插件设置中配置视频模型 API 密钥，请勿在聊天窗口发送密钥。'
              : '请在插件设置中配置所选的共用或独立图片密钥。独立模式不会回退到共用账户，请勿发送密钥到聊天窗口。'
          const { output, previews } = await presentResult(
            result,
            storage,
            attachments
              ? async (data, image, mimeType) => {
                  const { attachmentId } = await attachments.saveImage({
                    data,
                    mediaType: mimeType,
                    name: image.versionId,
                  })
                  if (!attachmentId) throw Error()
                  return { attachmentId }
                }
              : undefined,
          )
          if (output.success && previews.length)
            Object.assign(
              output.data as object,
              { attachment: previews[0] },
              previews.length > 1 ? { attachments: previews } : {},
            )
          return output
        },
      })),
  }
}
export type NativeTool = ReturnType<
  ReturnType<typeof toolAdapter>['list']
>[number]
