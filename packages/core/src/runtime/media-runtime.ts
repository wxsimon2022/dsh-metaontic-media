import type { RuntimeContext, RuntimeStatus } from '@metaontic/media-contracts'
import { MediaError, toMediaError } from '@metaontic/media-shared'
export class MediaRuntime {
  #status: RuntimeStatus = 'created'
  #context?: RuntimeContext
  constructor(context: RuntimeContext) {
    this.#context = context
  }
  getStatus() {
    return this.#status
  }
  async initialize() {
    if (this.#status === 'disposed') throw new MediaError('RUNTIME_DISPOSED')
    if (this.#status === 'ready' || this.#status === 'unconfigured') return
    if (this.#status !== 'created') throw new MediaError('RUNTIME_NOT_READY')
    this.#status = 'initializing'
    try {
      const ctx = this.#context
      if (
        !ctx?.platform.version ||
        !ctx.platform.name ||
        !ctx.logger ||
        !ctx.storage
      )
        throw new MediaError('RUNTIME_NOT_READY')
      const configured = await ctx.config.isConfigured()
      if (this.getStatus() === 'disposed')
        throw new MediaError('RUNTIME_DISPOSED')
      this.#status = configured ? 'ready' : 'unconfigured'
    } catch (error) {
      if (this.getStatus() !== 'disposed') this.#status = 'failed'
      throw toMediaError(error, 'INVALID_CONFIG')
    }
  }
  getContext() {
    if (this.#status === 'disposed') throw new MediaError('RUNTIME_DISPOSED')
    if (!this.#context || !['ready', 'unconfigured'].includes(this.#status))
      throw new MediaError('RUNTIME_NOT_READY')
    return this.#context
  }
  testConnection() {
    const { config, client } = this.getContext()
    if (!client) throw new MediaError('RUNTIME_NOT_READY')
    return client.testConnection(config.read().apiKey ?? '')
  }
  async dispose() {
    const ctx = this.#context
    this.#context = undefined
    this.#status = 'disposed'
    try {
      await ctx?.dispose?.()
    } catch (error) {
      throw toMediaError(error, 'DISPOSE_FAILED')
    }
  }
}
