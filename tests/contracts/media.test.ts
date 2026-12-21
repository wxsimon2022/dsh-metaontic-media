import { expect, expectTypeOf, test } from 'vitest'
import type {
  ImageReference,
  MediaReference,
  MediaAsset,
  ImageAsset,
  ImageGenerateInput,
  MediaTask,
  VideoAsset,
} from '@metaontic/media-contracts'
import {
  imageCapabilities,
  imageSizes,
  mediaModels,
  imageResolutions,
} from '@metaontic/media-shared'

test('素材引用保持兼容，来源互斥，异步任务结果按媒体类型区分', () => {
  expectTypeOf<ImageReference>().toEqualTypeOf<MediaReference>()
  expectTypeOf<{
    assetId: string
    url: string
  }>().not.toExtend<MediaReference>()
  expectTypeOf<
    Extract<MediaAsset, { mediaType: 'image' }>
  >().toEqualTypeOf<ImageAsset>()
  expectTypeOf<
    Extract<MediaTask<VideoAsset>, { status: 'succeeded' }>['assets']
  >().toEqualTypeOf<VideoAsset[]>()
  expectTypeOf<
    Extract<
      keyof ImageGenerateInput,
      'duration' | 'firstFrame' | 'generateAudio'
    >
  >().toBeNever()
})

test('图片适配能力排除本地比例、自动选项和未来视频档位', () => {
  expect(Object.keys(imageCapabilities)).toEqual([...mediaModels.imageModel])
  expect(imageResolutions).toEqual(['auto', '1K', '2K'])
  for (const cap of Object.values(imageCapabilities)) {
    expect(cap).toMatchObject({
      mediaType: 'image',
      inputMediaTypes: ['image'],
      outputMediaTypes: ['image'],
      asyncTasks: true,
      maxReferences: 4,
      supportedAspectRatios: Object.keys(imageSizes),
      supportedResolutions: ['1K', '2K'],
    })
    expect(cap.maxInputImages).toBe(cap.maxReferences)
  }
})
