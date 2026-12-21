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
            const attachment = value.success
              ? (value.data as { attachment?: unknown })?.attachment
              : undefined
            return [
              {
                type: 'text',
                text: JSON.stringify(withoutLocalImagePaths(value)),
              },
              ...(attachment ? [{ type: 'image' as const, attachment }] : []),
            ] as const
          },
        },
        async execute(args: unknown) {
          const result = await tools.execute(name, args)
          if (!result.success && result.error.code === 'CONFIG_MISSING')
            result.error.message =
              '请在插件设置中配置共用或独立图片密钥，不要发送到聊天窗口。'
          if (
            attachments &&
            result.success &&
            (name === 'image_edit' ||
              name === 'image_generate' ||
              name === 'asset_get' ||
              name === 'asset_restore')
          ) {
            const payload =
              result.data as import('@metaontic/media-contracts').ImageGenerateResult & {
                attachment?: unknown
              }
            const image = payload.images[0]
            try {
              const data = await storage.read(image.path)
              if (data)
                payload.attachment = await attachments.saveImage({
                  data,
                  mediaType: image.mimeType,
                  name: image.versionId,
                })
            } catch {
              payload.warning = [
                payload.warning,
                '附件预览不可用，请使用已保存的本地文件。',
              ]
                .filter(Boolean)
                .join(' ')
            }
          }
          return withoutLocalImagePaths(result)
        },
      })),
  }
}
export type NativeTool = ReturnType<
  ReturnType<typeof toolAdapter>['list']
>[number]
