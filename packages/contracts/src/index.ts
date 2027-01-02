import type { AppError } from './media/media-types.js'
import type { ImageClient } from './media/image.js'
import type { VideoClient } from './media/video.js'
export type PlatformId = 'dsh' | 'workbuddy' | 'mcp'
export interface MediaUserConfig {
  apiKey: string
}
export type RuntimeConfig = Partial<MediaUserConfig>
export type Capability = 'image' | 'video' | 'text'
export interface CredentialProvider {
  resolve(capability: Capability): Promise<string | undefined>
}
export interface ConfigProvider {
  read(): Readonly<RuntimeConfig>
  isConfigured(): boolean
  summary(): {
    configured: boolean
  }
}
export interface Logger {
  info(message: string): void
  debug(message: string): void
  warn(message: string): void
  error(message: string): void
}
export type DeliveryFile =
  | {
      mode: 'default_storage' | 'workspace'
      relativeFile: string
      filename: string
      size: number
    }
  | { mode: 'native' | 'unavailable' }

export interface StorageProvider {
  readDesignFont?(
    family: 'sans' | 'serif',
  ): Promise<{ name: string; bytes: Uint8Array } | undefined>
  // 任务日志和固定版本素材要求原子、独占发布；false 表示已存在，不能覆盖。
  writeOnce?(path: string, data: Uint8Array): Promise<boolean>
  // 只接收业务已验证的文件字节；交付根由可信宿主配置，而非工具参数决定。
  stageDelivery?(
    versionId: string,
    filename: string,
    data: Uint8Array,
  ): Promise<DeliveryFile>
  listVideoTaskIds?(): Promise<string[]>
  stageVideoDelivery?(
    versionId: string,
    data: Uint8Array,
  ): Promise<DeliveryFile>
  readPreview?(path: string, limit: number): Promise<Uint8Array | undefined>
  studioScope?: string
  stageBundle?(id: string, data: Uint8Array): Promise<DeliveryFile>
  manifests?: import('./media/asset-version.js').ManifestStorage
  importImage?(path: string): Promise<Uint8Array>
  saveImage?(filename: string, data: Uint8Array): Promise<string>
  read(path: string): Promise<Uint8Array | undefined>
  write(path: string, data: Uint8Array): Promise<void>
  exists(path: string): Promise<boolean>
  remove(path: string): Promise<void>
}
export interface LegacyContext {
  platform: PlatformId
  commonPrompt?: string
  environment: 'test' | 'production'
  version: string
  config: { read(): { locale?: string } }
  logger?: Pick<Logger, 'info'>
  storage?: StorageProvider
}

export type Result<T> =
  { success: true; data: T } | { success: false; error: AppError }
export type MediaResult<T> = Result<T>
export type ToolResult<T = unknown> = MediaResult<T>
export type ConnectionStatus =
  | 'SUCCESS'
  | 'CONFIG_MISSING'
  | 'INVALID_API_KEY'
  | 'PERMISSION_DENIED'
  | 'RATE_LIMITED'
  | 'NETWORK_ERROR'
  | 'TIMEOUT'
  | 'SERVICE_UNAVAILABLE'
  | 'INVALID_RESPONSE'
export interface ConnectionTestResult {
  success: boolean
  code: ConnectionStatus
  message: string
  httpStatus?: number
  models?: string[]
}
export interface ConnectionClient {
  testConnection(key: string): Promise<ConnectionTestResult>
}
export interface Platform {
  packageName?: string
  latestVersion?: () => Promise<string>
  id: PlatformId
  name: string
  version: string
}
export interface RuntimeContext {
  preferences?: import('./media/models.js').PreferencesProvider
  credentials?: CredentialProvider
  imageClient?: ImageClient
  videoClient?: VideoClient
  client?: ConnectionClient
  platform: Readonly<Platform>
  config: ConfigProvider
  logger: Logger
  storage: StorageProvider
  dispose?: () => void | Promise<void>
}
export type RuntimeStatus =
  'created' | 'initializing' | 'ready' | 'unconfigured' | 'failed' | 'disposed'
export interface ToolContext extends Pick<
  RuntimeContext,
  | 'platform'
  | 'logger'
  | 'storage'
  | 'imageClient'
  | 'videoClient'
  | 'preferences'
> {
  articles: Map<string, import('./media/image.js').ArticleComposeInput>
  assets: Map<string, import('./media/image.js').ImageAsset>
  resolveImage(
    assetId: string,
  ): import('./media/image.js').GeneratedImage | undefined
  testConnection?: (capability?: Capability) => Promise<ConnectionTestResult>
  toolCount?: number
  status: 'ready' | 'unconfigured'
  config: ReturnType<ConfigProvider['summary']>
}
export interface ToolDefinition<I = unknown, O = unknown> {
  name: string
  description: string
  inputSchema: {
    safeParse(input: unknown):
      | { success: true; data: I }
      | {
          success: false
          error?: { issues: readonly { path: readonly PropertyKey[] }[] }
        }
  }
  execute(input: I, context: ToolContext): O | Promise<O>
}
export * from './media/image.js'

export * from './media/media-types.js'
export * from './media/media-asset.js'
export * from './media/media-task.js'
export * from './media/asset-version.js'

export * from './media/models.js'

export * from './media/video.js'
