import type {
  ImageGenerateInput,
  ToolContext,
  ImageEditInput,
  ImageGenerateResult,
  ToolDefinition,
} from '@metaontic/media-contracts'
import {
  ImageService,
  imageSchema,
  editSchema,
  inspectSchema,
} from '@metaontic/media-core'
import { MediaError } from '@metaontic/media-shared'
import { articleComposeTool } from '../article/index.js'

async function create(
  input: ImageGenerateInput | ImageEditInput,
  ctx: ToolContext,
) {
  const { replace } = input
  const template = replace ? ctx.articles.get(replace.articleId) : undefined
  const slot = template?.images.find((item) => item.slot === replace?.slot)
  if (replace && !slot) throw new MediaError('INVALID_ARGUMENT')
  const service = new ImageService(ctx.imageClient, ctx.storage, ctx.assets)
  const result =
    'images' in input
      ? await service.edit(input)
      : await service.generate(input)
  if (replace && template && slot && !result.warning) {
    try {
      result.article = await articleComposeTool.execute(
        {
          ...template,
          images: template.images.map((item) =>
            item === slot
              ? {
                  ...item,
                  assetId: result.images[0].assetId,
                  alt: replace.alt ?? item.alt,
                }
              : item,
          ),
        },
        ctx,
      )
    } catch {
      result.warning =
        '图片已保存，文章更新失败。请用新素材重新组装文章，不要重复生图。'
    }
  }
  return result
}
export const imageGenerateTool = Object.freeze({
  name: 'image_generate',
  description:
    '仅从零创作，修改原图或参考创作必须用 image_edit。size 指最终宽x高，fit 指补边或裁切，quality 默认 preview，high 需额外授权。根据具体提示词生成一张实际图片，适用于文生图、文章封面、正文配图、产品宣传图、社交媒体视觉、摄影、插画和海报创作。用户明确要求生成图片时才调用；仅写提示词、分析创意或规划配图时不要调用。输入 prompt（必填，1–12000 字符）；aspectRatio（可选，支持 1:1、4:3、3:2、16:9、3:4、2:3、9:16、2.35:1（本地处理）；默认封面 16:9、其他用途 1:1）；count（可选，仅支持 1，默认 1）；purpose（可选 cover、illustration、general，默认 general）。返回真实图片素材标识、路径、MIME 类型和图片元数据；支持的宿主可同时收到图片内容。生成可能消耗账户额度；遵守用户授权，凭证缺失返回 CONFIG_MISSING，参数错误返回 INVALID_ARGUMENT，失败或超时不得自动重试。',
  inputSchema: imageSchema,
  async execute(input, ctx) {
    return create(input, ctx)
  },
} satisfies ToolDefinition<ImageGenerateInput, ImageGenerateResult>)

export const imageEditTool = Object.freeze({
  name: 'image_edit',
  description:
    '依据原图局部修改或按顺序参考创作。仅改变尺寸时 mode=resize，单图加 size，不传 quality 或 aspectRatio，本地免费且不按提示词改动内容。默认 mode=edit，只在用户授权将指定图片发送给 MetaOntic 并承担可能费用后调用。首图为底图，在 prompt 中标明各图用途、修改点及保留项。默认 preview、单张，high 需额外授权。返回新素材 ID、父版本、实际尺寸和文件路径。不能保证像素一致，不支持蒙版，不得降级文生图或在失败后自动重提。',
  inputSchema: editSchema,
  execute(input, ctx) {
    return create(editSchema.parse(input), ctx)
  },
} satisfies ToolDefinition)
export const imageInspectTool = Object.freeze({
  name: 'image_inspect',
  description:
    '本地导入已授权图片或按 assetId 查询格式、尺寸、字节数、比例、透明通道、历史及最新版本。不理解画面内容，不联网、不计费。',
  inputSchema: inspectSchema,
  execute(input, ctx) {
    return new ImageService(undefined, ctx.storage, ctx.assets).inspect(
      inspectSchema.parse(input).image,
    )
  },
} satisfies ToolDefinition)
