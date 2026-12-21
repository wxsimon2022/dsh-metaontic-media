import { z } from 'zod/v4'
import { sceneRatios, sizePattern } from '@metaontic/media-core'
import {
  imageProfile,
  imageLimits,
  imageRatios as ratios,
  imageResolutions,
} from '@metaontic/media-shared'

const dimensions = { dependencies: { width: ['height'], height: ['width'] } }
const ratioHelp =
  '图片宽高比，默认 auto。横屏视频、风景通常 16:9，竖屏视频 9:16，头像 1:1，小红书 3:4。21:9、2.35:1 通过本地处理。明确像素时不要附加推断比例。'
export const modelName = z.string().trim().min(1).max(128)
const base = z.strictObject({
  model: modelName
    .optional()
    .describe(
      '仅本次生成或模型编辑使用的图片模型名称、别名或完整 ID。通过 media_model_list 查询。不传则采用用户偏好或系统默认。不会保存，不用于本地缩放压缩。',
    ),
  prompt: z
    .string()
    .trim()
    .min(1)
    .max(imageLimits.prompt)
    .describe(
      '需要生成的图片画面描述，建议说明主体、场景、构图、视觉风格、光线、细节和必须显示的原文。Describe subject, setting, action, composition, style and lighting.',
    ),
  aspectRatio: z
    .enum(ratios)
    .optional()
    .meta({
      default: 'auto',
      description:
        ratioHelp +
        '自动按用途选择。Defaults to 16:9 for cover and 1:1 for general.',
    }),
  resolution: z.enum(imageResolutions).optional().meta({
    default: 'auto',
    description:
      '模型清晰度档位，仅在用户明确指定时设置。auto 默认标准档 1K，2K 可能额外收费，须获授权。具体像素取决于比例，不是最终文件尺寸。',
  }),
  count: z
    .number()
    .int()
    .min(1)
    .max(imageProfile.maxOutputCount)
    .optional()
    .meta({
      default: 1,
      const: imageProfile.maxOutputCount,
      description:
        '生成图片数量，默认 1 张。Only 1 is supported per call. 渠道单次仅一张，用户明确要求且授权多张费用后才可逐张调用，失败即停。',
    }),
  width: z
    .number()
    .int()
    .min(1)
    .max(imageLimits.outputEdge)
    .optional()
    .describe(
      '最终文件目标像素宽度，必须和 height 同时提供，仅在用户要求精确尺寸时设置。可能需要本地缩放或补边。',
    ),
  height: z
    .number()
    .int()
    .min(1)
    .max(imageLimits.outputEdge)
    .optional()
    .describe(
      '最终文件目标像素高度，必须和 width 同时提供，仅在用户要求精确尺寸时设置。不要与明确比例冲突。',
    ),
  purpose: z
    .enum(Object.keys(sceneRatios) as (keyof typeof sceneRatios)[])
    .optional()
    .meta({
      default: 'general',
      description:
        'Defaults to general. 根据上下文选择图片用途，编辑优先继承底图。' +
        Object.entries(sceneRatios)
          .map(([k, v]) => k + ' ' + v)
          .join('、'),
    }),
  size: z
    .string()
    .regex(sizePattern)
    .optional()
    .describe(
      '兼容旧版最终尺寸写法，如 1440x1440，每边 1–4096。优先使用 width 和 height，重复提供必须一致。',
    ),
  quality: z
    .enum(['preview', 'high'])
    .optional()
    .describe(
      '兼容旧版清晰度，preview 对应 1K，high 对应需要费用授权的 2K。优先设置 resolution，不得冲突。',
    ),
  fit: z
    .enum(['contain', 'cover'])
    .optional()
    .describe(
      '精确尺寸或本地调整时默认 contain 等比缩放补透明边。明确允许中心裁切才用 cover。',
    ),
  replace: z
    .strictObject({
      articleId: z
        .string()
        .uuid()
        .describe('当前工作空间 article_compose 返回的文章 ID。'),
      slot: z
        .string()
        .regex(/^[a-z0-9][a-z0-9-]{0,63}$/)
        .describe('只替换此文章插槽，例如 cover。'),
      alt: z
        .string()
        .trim()
        .min(1)
        .max(240)
        .optional()
        .describe('可选替代文本，省略则保留原说明。'),
    })
    .optional()
    .describe('仅替换已有文章中的一张图时填写，另存新文章。'),
})
export const imageSchema = base.meta({
  ...dimensions,
  description:
    '从零生成一张图片。仅 prompt 必填，用户未指定其他参数时自动选择。',
})
export const asset = z.strictObject({
  versionId: z
    .string()
    .uuid()
    .optional()
    .describe('指定作品的历史版本 ID，省略时读取当前版本。'),
  assetId: z
    .string()
    .uuid()
    .describe('优先使用本工作空间中已明确选择的图片素材 ID。'),
})
const file = z.strictObject({
  localPath: z
    .string()
    .min(1)
    .max(160)
    .describe(
      '用户授权放入输出根目录 imports 下的单层 PNG 或 JPEG 文件名，例如 人物.png，禁止绝对路径或目录。',
    ),
})
const remote = z.strictObject({
  url: z
    .string()
    .max(4096)
    .url()
    .regex(/^https:\/\//i)
    .describe(
      '仅限用户明确授权下载与编辑的公网 HTTPS 图片直链。禁止内网、重定向、凭证和非默认端口。',
    ),
})
export const inspectSchema = z.strictObject({
  image: z
    .union([asset, file])
    .describe(
      '选择一个本地来源，assetId 或 localPath 二选一。不下载网络图片。',
    ),
})
export const editSchema = base
  .extend({
    prompt: z
      .string()
      .trim()
      .min(1)
      .max(imageLimits.prompt)
      .describe(
        '需要修改的区域、内容和目标效果。写明保持不变的人物、物体、服装、构图、背景与风格，多图时按序说明每张用途。',
      ),
    aspectRatio: z
      .enum(ratios)
      .optional()
      .meta({
        default: 'auto',
        description: ratioHelp + '编辑时 auto 优先继承首张原图实际比例。',
      }),
    images: z
      .array(
        z
          .union([asset, file, remote])
          .describe('每项只能指定一种来源，优先 assetId。'),
      )
      .min(1)
      .max(imageProfile.maxReferences)
      .describe(
        '编辑原图或有序创作参考图。第一张是底图，之后按顺序提供参考。优先使用之前结果的 assetId。最多四张，合计不超过 24 MiB。',
      ),
    mode: z
      .enum(['edit', 'resize', 'compress'])
      .optional()
      .describe(
        '默认 edit 上传参考图并可能收费。单图本地处理请选择 resize 调尺寸或 compress 压缩，只接受本地素材，不要指定清晰度。',
      ),
    maxBytes: z
      .number()
      .int()
      .min(1)
      .max(imageLimits.referenceBytes)
      .optional()
      .describe(
        '仅本地压缩的目标字节上限，100KB 用 100000。保持像素尺寸，不透明图片可能转为 JPEG。',
      ),
  })
  .meta({
    ...dimensions,
    description:
      '基于明确的图片编辑或参考创作。必须提供 prompt 和 images，绝不能降级为纯文生图。',
  })
