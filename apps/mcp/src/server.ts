import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js'
import type {
  ConfigProvider,
  Logger,
  StorageProvider,
} from '@metaontic/media-contracts'
import { createImageClient, testConnection } from '@metaontic/media-sdk'
import { createMediaApp, describeTools } from '@metaontic/media-tools'
import { configAdapter } from './adapters/config.js'
import { loggerAdapter } from './adapters/logger.js'
import { storageAdapter } from './adapters/storage.js'

export interface McpOptions {
  version: string
  env?: Readonly<Record<string, string | undefined>>
  storage?: StorageProvider
  logger?: Logger
}

export async function createMcpServer(options: McpOptions) {
  const config: ConfigProvider = configAdapter(options.env)
  const app = await createMediaApp({
    client: { testConnection },
    imageClient: createImageClient(async () => ({ config })),
    platform: { id: 'workbuddy', name: 'WorkBuddy', version: options.version },
    config,
    logger: options.logger ?? loggerAdapter(config),
    storage: options.storage ?? storageAdapter(),
  })
  const server = new Server(
    { name: 'metaontic-media-mcp', version: options.version },
    { capabilities: { tools: {} } },
  )
  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: describeTools(app.tools).map(({ name, description, schema }) => ({
      name,
      description,
      inputSchema: { ...schema, type: 'object' as const },
    })),
  }))
  server.setRequestHandler(CallToolRequestSchema, async ({ params }) => {
    const result = await app.tools.execute(params.name, params.arguments)
    return {
      isError: !result.success,
      structuredContent: result,
      content: [{ type: 'text', text: JSON.stringify(result) }],
    }
  })
  let disposed: Promise<void> | undefined
  return {
    server,
    async start() {
      await server.connect(new StdioServerTransport())
    },
    async close() {
      disposed ??= server.close().finally(() => app.dispose())
      await disposed
    },
  }
}
