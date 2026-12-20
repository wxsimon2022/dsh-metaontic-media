import { commonPrompt } from '@metaontic/media-prompts'
import { toolAdapter } from '../adapters/tools.js'
import { createImageClient, testConnection } from '@metaontic/media-sdk'
import { createMediaApp } from '@metaontic/media-tools'
import { version } from '../../../../package.json'
import { configAdapter } from '../adapters/config-adapter.js'
import { loggerAdapter } from '../adapters/logger-adapter.js'
import { storageAdapter } from '../adapters/storage-adapter.js'
import type { StorageProvider } from '@metaontic/media-contracts'
export interface WorkBuddyOptions {
  env?: Readonly<Record<string, string | undefined>>
  storage?: StorageProvider
  dispose?(): void | Promise<void>
}
export async function createWorkBuddyApp(options: WorkBuddyOptions = {}) {
  const config = configAdapter(options.env)
  const app = await createMediaApp({
    imageClient: createImageClient(async () => ({ config })),
    client: { testConnection },
    platform: {
      id: 'workbuddy',
      name: 'WorkBuddy',
      version,
    },
    config,
    logger: loggerAdapter(config),
    storage: options.storage ?? storageAdapter(),
    dispose: options.dispose?.bind(options),
  })
  return {
    ...app,
    prompt: { text: commonPrompt, version },
    adapter: toolAdapter(app.tools),
    testConnection: () => app.runtime.testConnection(),
  }
}
