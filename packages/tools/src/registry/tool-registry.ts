import type { ToolDefinition, ToolResult } from '@metaontic/media-contracts'
import type { MediaRuntime } from '@metaontic/media-core'
import { MediaError, toMediaError } from '@metaontic/media-shared'
import type { GeneratedImage } from '@metaontic/media-contracts'

export class ToolRegistry {
  #tools = new Map<string, ToolDefinition>()
  #images = new Map<string, GeneratedImage>()
  constructor(private readonly runtime: MediaRuntime) {}
  register<I, O>(tool: ToolDefinition<I, O>) {
    if (this.has(tool.name)) throw new MediaError('TOOL_ALREADY_REGISTERED')
    this.#tools.set(tool.name, tool)
  }
  get(name: string) {
    return this.#tools.get(name)
  }
  has(name: string) {
    return this.#tools.has(name)
  }
  list() {
    return [...this.#tools.values()]
  }
  unregister(name: string) {
    return this.#tools.delete(name)
  }
  clear() {
    this.#tools.clear()
    this.#images.clear()
  }
  async execute(name: string, input: unknown = {}): Promise<ToolResult> {
    try {
      const { platform, config, storage, logger, imageClient, client } =
        this.runtime.getContext()
      const status = this.runtime.getStatus()
      if (status !== 'ready' && status !== 'unconfigured')
        throw new MediaError('RUNTIME_NOT_READY')
      const tool = this.get(name)
      if (!tool) throw new MediaError('TOOL_NOT_FOUND')
      const parsed = tool.inputSchema.safeParse(input)
      if (!parsed.success) throw new MediaError('INVALID_ARGUMENT')
      const data = await tool.execute(parsed.data, {
        imageClient,
        platform,
        logger,
        storage,
        status,
        resolveImage: (assetId) => this.#images.get(assetId),
        config: config.summary(),
        testConnection: client
          ? () => client.testConnection(config.read().apiKey ?? '')
          : undefined,
      })
      if (name === 'image_generate' && data && typeof data === 'object') {
        const images = (data as { images?: unknown }).images
        if (Array.isArray(images))
          for (const image of images) {
            if (
              image &&
              typeof image === 'object' &&
              typeof (image as GeneratedImage).assetId === 'string' &&
              typeof (image as GeneratedImage).path === 'string'
            ) {
              this.#images.set(
                (image as GeneratedImage).assetId,
                image as GeneratedImage,
              )
              if (this.#images.size > 64)
                this.#images.delete(this.#images.keys().next().value!)
            }
          }
      }
      this.runtime.getContext()
      const secret = config.read().apiKey
      const json = JSON.stringify(data)
      if (!json) throw new MediaError('TOOL_EXECUTION_FAILED')
      const safeData: unknown = JSON.parse(json, (key, value: unknown) => {
        if (
          secret &&
          (key.includes(secret) ||
            (typeof value === 'string' &&
              (value === secret || value.includes(secret))))
        )
          throw new MediaError('TOOL_EXECUTION_FAILED')
        return value
      })
      return { success: true, data: safeData }
    } catch (error) {
      return {
        success: false,
        error: toMediaError(error, 'TOOL_EXECUTION_FAILED').toJSON(),
      }
    }
  }
}
