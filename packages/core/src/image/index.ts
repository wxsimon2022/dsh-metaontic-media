import type {
  ImageClient,
  ImageGenerateInput,
  ImageGenerateResult,
  ImageRatio,
  StorageProvider,
} from '@metaontic/media-contracts'
import { MediaError } from '@metaontic/media-shared'
import { z } from 'zod/v4'
import { imageMetadata } from './metadata.js'

// 与 Seedream 的 preview 档一致。固定单张，不能把 count 扩展为多次付费请求。
const sizes = {
  '1:1': '1024x1024',
  '4:3': '1152x864',
  '3:2': '1248x832',
  '16:9': '1424x800',
  '3:4': '864x1152',
  '2:3': '832x1248',
  '9:16': '800x1424',
} satisfies Record<ImageRatio, string>
export const imageSchema = z.strictObject({
  prompt: z.string().trim().min(1),
  aspectRatio: z.enum(Object.keys(sizes) as ImageRatio[]).optional(),
  count: z.literal(1).optional(),
  purpose: z.enum(['cover', 'illustration', 'general']).optional(),
})
export class ImageService {
  constructor(
    private readonly client: ImageClient,
    private readonly storage: StorageProvider,
  ) {}
  async generate(input: ImageGenerateInput): Promise<ImageGenerateResult> {
    const parsed = imageSchema.safeParse(input)
    if (!parsed.success) throw new MediaError('INVALID_ARGUMENT')
    const {
      prompt,
      purpose = 'general',
      count = 1,
      aspectRatio = purpose === 'cover' ? '16:9' : '1:1',
    } = parsed.data
    const bytes = await this.client.generate({
      prompt,
      size: sizes[aspectRatio],
      count,
    })
    const { extension, ...meta } = imageMetadata(bytes)
    const assetId = crypto.randomUUID()
    const filename = assetId + '.' + extension
    let path = filename
    try {
      if (this.storage.saveImage)
        path = await this.storage.saveImage(filename, bytes)
      else await this.storage.write(filename, bytes)
    } catch {
      throw new MediaError('IMAGE_SAVE_FAILED')
    }
    return {
      purpose,
      aspectRatio,
      count,
      images: [{ assetId, ...meta, path, bytes: bytes.byteLength }],
    }
  }
}
