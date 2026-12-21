import { assetTools } from './asset/index.js'
import {
  imageGenerateTool,
  imageEditTool,
  imageInspectTool,
} from './image/index.js'
import { articleComposeTool } from './article/index.js'
export { imageGenerateTool, imageEditTool, imageInspectTool }
export { articleComposeTool }
import { z } from 'zod/v4'
import type { RuntimeContext } from '@metaontic/media-contracts'
import { MediaRuntime } from '@metaontic/media-core'
import { ToolRegistry } from './registry/tool-registry.js'
import { healthCheck } from './health-check.js'
import { connectionTest } from './connection-test.js'
export { ToolRegistry, healthCheck }

export const publicTools = Object.freeze([
  healthCheck,
  connectionTest,
  imageGenerateTool,
  imageEditTool,
  imageInspectTool,
  articleComposeTool,
  ...assetTools,
])
export function describeTools(registry: ToolRegistry) {
  return registry.list().map(({ name, description, inputSchema }) => {
    if (!(inputSchema instanceof z.ZodObject))
      throw new Error('无法转换工具参数 ' + name)
    const schema = z.toJSONSchema(inputSchema, {
      target: 'draft-7',
      io: 'input',
    })
    if (
      /api[_-]?key|authorization|access[_-]?token/i.test(
        JSON.stringify({ name, schema }),
      )
    )
      throw new Error('工具不得包含凭证字段')
    return { name, description, schema }
  })
}
export async function createMediaApp(context: RuntimeContext) {
  const runtime = new MediaRuntime(context)
  const tools = new ToolRegistry(runtime)
  async function dispose() {
    tools.clear()
    await runtime.dispose()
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
