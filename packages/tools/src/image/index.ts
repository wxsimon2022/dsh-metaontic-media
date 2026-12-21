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
    '根据 prompt 生成一张图片并保存到 MCP 用户的本地媒体目录，适用于明确要求实际生成图片或封面/配图的场景。仅在调用方已获得用户授权后调用；可能产生 MetaOntic AI 模型服务费用。输入：prompt 必填；aspectRatio 可选（支持模型声明的比例）；count 可选且当前仅支持 1；purpose 可选，为 cover、illustration 或 general。封面默认 16:9，其他默认 1:1。返回图片 assetId、文件路径、MIME 类型和图片元数据；MCP 客户端同时尽可能收到标准 image 内容块。无凭证返回 CONFIG_MISSING；参数错误返回 INVALID_ARGUMENT；失败或超时不得自动重提。',
  inputSchema: imageSchema,
  async execute(input, { imageClient, storage }) {
    if (!imageClient) throw new MediaError('CONFIG_MISSING')
    return new ImageService(imageClient, storage).generate(input)
  },
} satisfies ToolDefinition<ImageGenerateInput, ImageGenerateResult>)
