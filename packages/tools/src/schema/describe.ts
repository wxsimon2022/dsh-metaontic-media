import { z } from 'zod/v4'
import type { ToolRegistry } from '../registry/tool-registry.js'
export const toolContractVersion = 3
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
