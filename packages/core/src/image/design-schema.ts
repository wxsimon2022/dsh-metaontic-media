import { z } from 'zod/v4'
export const fixedImage = z.strictObject({
  assetId: z.string().uuid(),
  versionId: z.string().uuid(),
})
const color = z.string().regex(/^#[a-fA-F0-9]{6}$/)
const size = z.number().int().min(1).max(4096)
const point = {
  x: z.number().int().min(0).max(4095),
  y: z.number().int().min(0).max(4095),
}
const box = { ...point, width: size, height: size }
export const textLayer = z.strictObject({
  kind: z.literal('text'),
  ...point,
  text: z
    .string()
    .min(1)
    .max(240)
    .regex(/^[^\p{Cc}\p{Cf}\p{Cs}]+(?:\n[^\p{Cc}\p{Cf}\p{Cs}]+)*$/u),
  size: z.number().int().min(8).max(512),
  color,
  gradientEnd: color.optional(),
  spacing: z.number().min(0).max(80).optional(),
  lineHeight: size.optional(),
  stroke: z
    .strictObject({ color, width: z.number().min(0.5).max(16) })
    .optional(),
  shadow: z
    .strictObject({
      color,
      dx: z.number().int().min(-64).max(64),
      dy: z.number().int().min(-64).max(64),
    })
    .optional(),
})
const layer = z.discriminatedUnion('kind', [
  textLayer,
  z.strictObject({
    kind: z.literal('rect'),
    ...box,
    color,
    gradientEnd: color.optional(),
  }),
  z.strictObject({
    kind: z.literal('image'),
    ...box,
    source: fixedImage,
    mask: fixedImage.optional(),
  }),
])
export const layout = z.strictObject({
  base: fixedImage.describe('原版底图，必须固定版本'),
  font: z.enum(['sans', 'serif']).optional().describe('整稿系统中文黑体或宋体'),
  layers: z
    .array(layer)
    .min(1)
    .max(24)
    .describe(
      '从下到上，左上原点像素坐标，文字 y 为首行基线，图片等比居中，蒙版用同尺寸 alpha',
    ),
  outputs: z
    .array(
      z.strictObject({
        width: size,
        height: size,
        fit: z.enum(['contain', 'cover']).optional(),
        format: z.enum(['png', 'jpeg']).optional(),
      }),
    )
    .min(1)
    .max(4)
    .optional()
    .describe('各自从排版原稿导出，默认 PNG 等比补透明边，裁切须明确同意'),
})
export type Layout = z.infer<typeof layout>
export const designRequest = z.strictObject({
  action: z
    .enum(['review', 'compose'])
    .describe('review 只分析，compose 新增本地版本'),
  versions: z
    .array(fixedImage)
    .min(1)
    .max(4)
    .optional()
    .describe('review 按顺序对照首张'),
  layout: layout.optional().describe('compose 专用，可在项目保存后重新排版'),
  profileId: z.string().uuid().optional().describe('按用户指定档案检查品牌色'),
  safeMargin: z
    .number()
    .min(0)
    .max(0.25)
    .optional()
    .describe('各边安全区比例，默认 0.05'),
})
