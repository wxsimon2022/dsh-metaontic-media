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
import { METAONTIC_MEDIA_MCP_INSTRUCTIONS } from '@metaontic/media-shared'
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
  const storage =
    options.storage ??
    storageAdapter((options.env ?? process.env).METAONTIC_OUTPUT_DIR)
  const app = await createMediaApp({
    client: { testConnection },
    imageClient: createImageClient(async () => ({ config })),
    platform: {
      id: 'mcp',
      name: 'MetaOntic Media MCP',
      version: options.version,
    },
    config,
    logger: options.logger ?? loggerAdapter(config),
    storage,
  })
  const server = new Server(
    { name: 'MetaOntic Media MCP', version: options.version },
    {
      capabilities: { tools: {} },
      instructions: METAONTIC_MEDIA_MCP_INSTRUCTIONS,
    },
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
    const publicResult = JSON.parse(JSON.stringify(result)) as typeof result
    const payload = publicResult.success ? publicResult.data : undefined
    const images =
      payload && typeof payload === 'object' && 'images' in payload
        ? ((payload as { images?: Array<{ path?: string }> }).images ?? [])
        : []
    if (images.length) for (const image of images) delete image.path
    const content: Array<
      | { type: 'text'; text: string }
      | { type: 'image'; data: string; mimeType: string }
    > = [{ type: 'text', text: JSON.stringify(publicResult) }]
    if (result.success && Array.isArray(images)) {
      const rawImages =
        result.data &&
        typeof result.data === 'object' &&
        'images' in result.data
          ? ((
              result.data as {
                images?: Array<{ path?: string; mimeType?: string }>
              }
            ).images ?? [])
          : []
      for (const image of rawImages) {
        if (!image.path || !image.mimeType) continue
        const bytes = await storage.read(image.path)
        if (bytes)
          content.push({
            type: 'image',
            data: Buffer.from(bytes).toString('base64'),
            mimeType: image.mimeType,
          })
      }
    }
    return {
      isError: !result.success,
      structuredContent: publicResult,
      content,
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
