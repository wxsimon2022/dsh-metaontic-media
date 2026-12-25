import { connectorAuth } from './auth.js'
import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js'
import { educationTools } from '@metaontic/media-tools'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { lessonFiles } from './files.js'

import { unischool } from './unischool.js'
import { failure } from './errors.js'
const authorize = connectorAuth(process.env)
const browser = unischool()
const files = lessonFiles(join(homedir(), 'MetaOntic', 'lessons'))
const tools = educationTools(browser, files.save, files)
const server = new Server(
  { name: 'metaontic-education-mcp', version: '__EDUCATION_VERSION__' },
  { capabilities: { tools: {} } },
)
server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: tools.map(({ name, description, inputSchema }) => ({
    name,
    description,
    inputSchema,
  })),
}))
let busy = false
server.setRequestHandler(CallToolRequestSchema, async ({ params }) => {
  const tool = tools.find((t) => t.name === params.name)
  const fail = (text: string) => ({
    isError: true,
    content: [{ type: 'text' as const, text }],
  })
  if (!tool || busy) return fail(failure(Error(busy ? 'BUSY' : 'UNKNOWN_TOOL')))
  busy = true
  try {
    await authorize(tool.name)
    const value = await tool.execute(params.arguments ?? {})
    const { jpeg, ...data } = value as Record<string, unknown>
    return {
      content: [
        { type: 'text' as const, text: JSON.stringify(data) },
        ...(typeof jpeg === 'string'
          ? [{ type: 'image' as const, data: jpeg, mimeType: 'image/jpeg' }]
          : []),
      ],
    }
  } catch (error) {
    return fail(failure(error))
  } finally {
    busy = false
  }
})
server.onclose = () => {
  void tools.find((t) => t.name === 'education_platform_close')!.execute({})
}
await server.connect(new StdioServerTransport())
process.once('SIGINT', () => void server.close())
process.once('SIGTERM', () => void server.close())
