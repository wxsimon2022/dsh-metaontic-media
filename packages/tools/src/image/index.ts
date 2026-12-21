import type {
  ImageGenerateInput,
  ToolContext,
  ImageEditInput,
  ImageGenerateResult,
  ToolDefinition,
} from '@metaontic/media-contracts'
import { ImageService } from '@metaontic/media-core'
import { imageSchema, editSchema, inspectSchema } from './schema.js'
import { MediaError } from '@metaontic/media-shared'
import { articleTemplate, composeVersion } from '@metaontic/media-core'

async function create(
  input: ImageGenerateInput | ImageEditInput,
  ctx: ToolContext,
) {
  const { replace } = input
  const template = replace
    ? await articleTemplate(ctx, replace.articleId)
    : undefined
  const slot = template?.images.find((item) => item.slot === replace?.slot)
  if (replace && !slot) throw new MediaError('INVALID_ARGUMENT')
  const service = new ImageService(ctx.imageClient, ctx.storage, ctx.assets)
  const result =
    'images' in input
      ? await service.edit(input)
      : await service.generate(input)
  if (replace && template && slot && !result.warning) {
    try {
      result.article = await composeVersion(
        {
          ...template,
          images: template.images.map((item) =>
            item === slot
              ? {
                  ...item,
                  assetId: result.images[0].assetId,
                  versionId: result.images[0].versionId,
                  alt: replace.alt ?? item.alt,
                }
              : item,
          ),
        },
        ctx,
        template,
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
    '用户明确要求生成图片时才调用，从零生成一张。只写提示词或方案时不调用，原图修改用 image_edit。根据上下文把主体、风格和画面文字写入 prompt，按用途选 purpose，不逐项追问。精确尺寸同时传 width、height，aspectRatio 和 resolution 默认 auto，冲突先询问。默认标准档一张，模型可能收费，2K 和额外张数需授权；获准多张时逐张设计，单次 count=1。失败或超时不自动重试。返回图片、素材、实际尺寸和文件位置。',
  inputSchema: imageSchema,
  async execute(input, ctx) {
    return create(input, ctx)
  },
} satisfies ToolDefinition<ImageGenerateInput, ImageGenerateResult>)

export const imageEditTool = Object.freeze({
  name: 'image_edit',
  description:
    '修改原图或参考创作时，prompt 写修改点和保留项，images 第一张为底图。上一张使用明确选中结果的 assetId。每张仅用 assetId、localPath、url 之一，下载和上传需授权。按用户指定的历史版本或交付顺序选图，默认继承原图比例、主体、构图和风格。只改尺寸用 resize，压缩用 compress 加 maxBytes，均为本地免费单图处理。默认 edit 会上传参考图并可能收费，须授权；禁止降级文生图和自动重试。不支持蒙版，不保证像素一致。返回实际文件、尺寸、字节数及版本。',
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
