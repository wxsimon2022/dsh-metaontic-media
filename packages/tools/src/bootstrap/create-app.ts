import { MediaRuntime } from '@metaontic/media-core'
import type { RuntimeContext } from '@metaontic/media-contracts'
import { ToolRegistry } from '../registry/tool-registry.js'
import { publicTools } from '../registry/public-tools.js'
export async function createMediaApp(context: RuntimeContext) {
  const runtime = new MediaRuntime(context)
  const tools = new ToolRegistry(runtime)
  let closing: Promise<void> | undefined
  function dispose() {
    tools.clear()
    return (closing ??= runtime.dispose())
  }
  try {
    await runtime.initialize()
    for (const tool of publicTools) tools.register<unknown, unknown>(tool)
    return { runtime, tools, dispose }
  } catch (error) {
    await dispose()
    throw error
  }
}
