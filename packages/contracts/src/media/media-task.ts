import type { MediaAsset } from './media-asset.js'
import type { AppError } from './media-types.js'

// 按素材类型分发，防止任务声明的媒体类型与结果不一致。
export type MediaTask<A extends MediaAsset = MediaAsset> = A extends MediaAsset
  ? {
      taskId: string
      mediaType: A['mediaType']
      createdAt: string
      updatedAt: string
      /** 仅上游提供真实进度时填写。 */
      progress?: number
    } & (
      | { status: 'pending' | 'queued' | 'running' | 'cancelled' | 'expired' }
      | { status: 'succeeded'; assets: A[] }
      | { status: 'failed'; error: AppError }
    )
  : never

export type MediaOperationResult<A extends MediaAsset = MediaAsset> =
  { mode: 'sync'; assets: A[] } | { mode: 'async'; task: MediaTask<A> }
