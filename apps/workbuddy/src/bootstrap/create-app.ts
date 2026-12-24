import { filePreferences } from '@metaontic/media-shared'
import { homedir } from 'node:os'
import { join } from 'node:path'
import * as fs from 'node:fs/promises'
import { credentialsFrom } from '@metaontic/media-shared'
import { commonPrompt } from '@metaontic/media-prompts'
import { toolAdapter } from '../adapters/tools.js'
import {
  createImageClient,
  createVideoClient,
  testConnection,
} from '@metaontic/media-sdk'
import { createMediaApp } from '@metaontic/media-tools'
import { version } from '../../../../package.json'
import { configAdapter } from '../adapters/config-adapter.js'
import { loggerAdapter } from '../adapters/logger-adapter.js'
import { storageAdapter } from '../adapters/storage-adapter.js'
import type { StorageProvider } from '@metaontic/media-contracts'
export interface WorkBuddyOptions {
  env?: Readonly<Record<string, string | undefined>>
  preferences?: import('@metaontic/media-contracts').PreferencesProvider
  storage?: StorageProvider
  dispose?(): void | Promise<void>
}
export async function createWorkBuddyApp(options: WorkBuddyOptions = {}) {
  const config = configAdapter(options.env)
  const credentials = credentialsFrom(config)
  const storage = options.storage ?? storageAdapter()
  const app = await createMediaApp({
    preferences: options.preferences ?? filePreferences(homedir(), join, fs),
    credentials,
    videoClient: createVideoClient(async () => ({ config, credentials })),
    imageClient: createImageClient(async () => ({ config, credentials })),
    client: { testConnection },
    platform: {
      id: 'workbuddy',
      name: 'WorkBuddy',
      version,
    },
    config,
    logger: loggerAdapter(config),
    storage,
    dispose: options.dispose?.bind(options),
  })
  return {
    ...app,
    prompt: { text: commonPrompt, version },
    adapter: toolAdapter(app.tools, storage),
    testConnection: () => app.runtime.testConnection(),
  }
}
