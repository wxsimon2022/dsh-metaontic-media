import { latestVersion } from './registry.js'
import { filePreferences } from '@metaontic/media-shared'
import { homedir } from 'node:os'
import { join } from 'node:path'
import * as fs from 'node:fs/promises'
import { credentialsFrom } from '@metaontic/media-shared'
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
import { METAONTIC_MEDIA_MCP_INSTRUCTIONS } from '@metaontic/media-tools'
import {
  createImageClient,
  createVideoClient,
  testConnection,
} from '@metaontic/media-sdk'
import {
  createMediaApp,
  describeTools,
  mcpResult,
} from '@metaontic/media-tools'
import { configAdapter } from './adapters/config.js'
import { loggerAdapter } from './adapters/logger.js'
import { storageAdapter } from './adapters/storage.js'

export interface McpOptions {
  version: string
  env?: Readonly<Record<string, string | undefined>>
  preferences?: import('@metaontic/media-contracts').PreferencesProvider
  storage?: StorageProvider
  logger?: Logger
}

export async function createMcpServer(options: McpOptions) {
  const config: ConfigProvider = configAdapter(options.env)
  const storage =
    options.storage ??
    storageAdapter(
      (options.env ?? process.env).METAONTIC_OUTPUT_DIR,
      (options.env ?? process.env).METAONTIC_LEGACY_WORKSPACE,
      (options.env ?? process.env).METAONTIC_DELIVERY_DIR,
    )
  const credentials = credentialsFrom(config)
  const app = await createMediaApp({
    preferences: options.preferences ?? filePreferences(homedir(), join, fs),
    credentials,
    client: { testConnection },
    videoClient: createVideoClient(async () => ({ config, credentials })),
    imageClient: createImageClient(async () => ({ config, credentials })),
    platform: {
      id: 'mcp',
      latestVersion,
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
    return mcpResult(result, storage)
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
