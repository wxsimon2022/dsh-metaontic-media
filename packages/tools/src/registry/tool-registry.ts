import type { ToolDefinition, ToolResult } from '@metaontic/media-contracts'
import type { MediaRuntime } from '@metaontic/media-core'
import { MediaError, toMediaError } from '@metaontic/media-shared'

export class ToolRegistry {
  #tools = new Map<string, ToolDefinition>()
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
        config: config.summary(),
        testConnection: client
          ? () => client.testConnection(config.read().apiKey ?? '')
          : undefined,
      })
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
