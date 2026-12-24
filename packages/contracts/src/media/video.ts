export type VideoRatio = '16:9' | '9:16' | '4:3' | '3:4' | '1:1'
export type VideoResolution = '480p' | '720p'
export interface VideoParameters {
  model: string
  duration: number
  aspectRatio: VideoRatio
  resolution: VideoResolution
  generateAudio: boolean
}
export interface VideoRequest extends VideoParameters {
  prompt: string
  firstFrame?: { data: Uint8Array; mimeType: string }
}
export interface VideoGenerateInput extends VideoParameters {
  requestId: string
  confirmed: true
  prompt: string
  firstFrame?:
    | { assetId: string; versionId: string }
    | { localPath: string }
    | { url: string }
}
// 上游 ID 与账户摘要只在任务记录内使用，不能返回给模型。
export interface VideoTaskHandle {
  id: string
  account: string
}
export type VideoTaskQuery =
  | { status: 'running' | 'failed' | 'cancelled' | 'expired' }
  | { status: 'succeeded'; bytes: Uint8Array }
export interface VideoClient {
  account(): Promise<string>
  submit(input: VideoRequest, account: string): Promise<VideoTaskHandle>
  query(handle: VideoTaskHandle): Promise<VideoTaskQuery>
}
export interface SavedVideo {
  assetId: string
  versionId: string
  mediaType: 'video'
  filename: string
  mimeType: 'video/mp4'
  size: number
  createdAt: string
  /** 请求规格，不假设是媒体实测规格。 */
  requested: VideoParameters
}
