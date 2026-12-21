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
    '根据具体提示词生成一张实际图片，适用于文生图、文章封面、正文配图、产品宣传图、社交媒体视觉、摄影、插画和海报创作。用户明确要求生成图片时才调用；仅写提示词、分析创意或规划配图时不要调用。输入 prompt（必填，1–12000 字符）；aspectRatio（可选，支持 1:1、4:3、3:2、16:9、3:4、2:3、9:16；默认封面 16:9、其他用途 1:1）；count（可选，仅支持 1，默认 1）；purpose（可选 cover、illustration、general，默认 general）。返回真实图片素材标识、路径、MIME 类型和图片元数据；支持的宿主可同时收到图片内容。生成可能消耗账户额度；遵守用户授权，凭证缺失返回 CONFIG_MISSING，参数错误返回 INVALID_ARGUMENT，失败或超时不得自动重试。',
  inputSchema: imageSchema,
  async execute(input, { imageClient, storage }) {
    if (!imageClient) throw new MediaError('CONFIG_MISSING')
    return new ImageService(imageClient, storage).generate(input)
  },
} satisfies ToolDefinition<ImageGenerateInput, ImageGenerateResult>)
