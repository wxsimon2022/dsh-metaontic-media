import { z } from 'zod/v4'
import type { ToolContext, ToolDefinition } from '@metaontic/media-contracts'
import { ImageService } from '@metaontic/media-core'
import { asset } from '../image/schema.js'

function local(ctx: ToolContext) {
  return new ImageService(undefined, ctx.storage, ctx.assets)
}
export const assetTools = [
  {
    name: 'asset_history',
    description:
      '免费查询指定图片作品的当前版本、历史序号、修改摘要及父版本。第二张是候选位置，第二版是同作品 V2。',
    inputSchema: asset.pick({ assetId: true }),
    execute(input, ctx) {
      return local(ctx).history(asset.parse(input).assetId)
    },
  },
  {
    name: 'asset_get',
    description:
      '免费查看当前图片或指定历史版本，返回素材与文件，不改变当前版本。',
    inputSchema: asset,
    async execute(input, ctx) {
      const { assetId, versionId } = asset.parse(input)
      return { images: [await local(ctx).get(assetId, versionId)] }
    },
  },
  {
    name: 'asset_restore',
    description:
      '仅在明确要求恢复时切换到指定历史版本，不删除记录、不调用模型、不收费。',
    inputSchema: asset.required(),
    async execute(input, ctx) {
      const { assetId, versionId } = asset.required().parse(input)
      return { images: [await local(ctx).restore(assetId, versionId)] }
    },
  },
] satisfies ToolDefinition[]
