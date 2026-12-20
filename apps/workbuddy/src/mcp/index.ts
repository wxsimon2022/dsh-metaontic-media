import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js'
import { createWorkBuddyApp } from '../index.js'

async function start() {
  const app = await createWorkBuddyApp()
  const server = new Server(
    { name: 'metaontic-media', version: app.prompt.version },
    { capabilities: { tools: {} }, instructions: app.prompt.text },
  )
  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: app.adapter.list(),
  }))
  server.setRequestHandler(CallToolRequestSchema, ({ params }) =>
    app.adapter.call(params.name, params.arguments),
  )
  let shutdown: Promise<void> | undefined
  function stop() {
    shutdown ??= server.close().finally(() => app.dispose())
    return shutdown
  }
  try {
    await server.connect(new StdioServerTransport())
    process.stdin.once('end', stop)
    process.once('SIGTERM', stop)
    process.once('SIGINT', stop)
    server.onclose = () => {
      void app.dispose()
    }
  } catch (error) {
    await stop()
    throw error
  }
}
start().catch(() => {
  console.error('MCP 服务启动失败')
  process.exitCode = 1
})
