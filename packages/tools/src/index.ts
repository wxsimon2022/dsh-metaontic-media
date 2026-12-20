import type { RuntimeContext } from '@metaontic/media-contracts'
import { MediaRuntime } from '@metaontic/media-core'
import { ToolRegistry } from './registry/tool-registry.js'
import { healthCheck } from './health-check.js'
export { ToolRegistry, healthCheck }

export async function createMediaApp(context: RuntimeContext) {
  const runtime = new MediaRuntime(context)
  const tools = new ToolRegistry(runtime)
  async function dispose() {
    tools.clear()
    await runtime.dispose()
  }
  try {
    await runtime.initialize()
    tools.register(healthCheck)
    return { runtime, tools, dispose }
  } catch (error) {
    await dispose()
    throw error
  }
}
