import type {
  ImageGenerateInput,
  ImageGenerateResult,
  ToolDefinition,
} from '@metaontic/media-contracts'
import { ImageService, imageSchema } from '@metaontic/media-core'
import { MediaError } from '@metaontic/media-shared'
export const imageGenerateTool = Object.freeze({
  name: 'image_generate',
  description:
    '按文字生成一张图片并保存到本机。仅在用户授权付费生成时调用，方案和提示词不调用。count 仅支持 1，封面默认 16:9，其他默认 1:1。失败或超时不得自动重提。',
  inputSchema: imageSchema,
  async execute(input, { imageClient, storage }) {
    if (!imageClient) throw new MediaError('CONFIG_MISSING')
    return new ImageService(imageClient, storage).generate(input)
  },
} satisfies ToolDefinition<ImageGenerateInput, ImageGenerateResult>)
