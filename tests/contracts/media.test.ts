import { expect, expectTypeOf, test } from 'vitest'
import type {
  GeneratedMediaType,
  ReferenceMediaType,
  MediaModelCapabilities,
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

test('声音仅能作为视频参考或视频属性，不能独立输出或创建任务', () => {
  expectTypeOf<GeneratedMediaType>().toEqualTypeOf<'image' | 'video'>()
  expectTypeOf<MediaAsset['mediaType']>().toEqualTypeOf<GeneratedMediaType>()
  expectTypeOf<MediaTask['mediaType']>().toEqualTypeOf<GeneratedMediaType>()
  expectTypeOf<ReferenceMediaType>().toEqualTypeOf<
    'image' | 'video' | 'audio'
  >()
  type Video = MediaModelCapabilities<'video', string, string>
  type Image = MediaModelCapabilities<'image', string, string>
  expectTypeOf<
    Video['inputMediaTypes'][number]
  >().toEqualTypeOf<ReferenceMediaType>()
  expectTypeOf<Image['inputMediaTypes'][number]>().toEqualTypeOf<'image'>()
  expectTypeOf<VideoAsset['hasAudio']>().toEqualTypeOf<boolean>()
})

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
