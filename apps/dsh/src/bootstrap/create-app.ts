import { defaults, type Preferences } from '../settings.js'
import { commonPrompt } from '@metaontic/media-prompts'
import { toolAdapter } from '../adapters/tools.js'
import { refs, reference, type Credentials } from '../adapters/credentials.js'
import { MediaError } from '@metaontic/media-shared'
import { createImageClient, testConnection } from '@metaontic/media-sdk'
import { createMediaApp } from '@metaontic/media-tools'
import { version } from '../../../../package.json'
import { configAdapter } from '../adapters/config-adapter.js'
import { loggerAdapter } from '../adapters/logger-adapter.js'
import { storageAdapter } from '../adapters/storage-adapter.js'
import type {
  RuntimeConfig,
  Logger,
  StorageProvider,
} from '@metaontic/media-contracts'
export interface DshHost {
  attachments?: import('../adapters/tools.js').Attachments
  readConfig?(): RuntimeConfig
  preferences?(): Promise<Preferences | undefined>
  credentials?: Credentials
  logger: Logger
  storage: StorageProvider
  dispose?(): void | Promise<void>
}
export async function createDshApp(host: DshHost) {
  let saved: string | undefined
  try {
    saved = (await host.credentials?.resolve(reference))?.value
  } catch {
    throw new MediaError('INVALID_CONFIG')
  }
  const config = configAdapter(() =>
    host.credentials ? { apiKey: saved } : (host.readConfig?.() ?? {}),
  )
  const app = await createMediaApp({
    client: { testConnection },
    imageClient: createImageClient(async () => {
      const value = (await host.preferences?.()) ?? defaults
      const ref = value.imageUseVideoKey ? reference : refs.imageApiKey
      const current = host.credentials
        ? (await host.credentials.resolve(ref))?.value
        : config.read().apiKey
      return {
        config: configAdapter(() => ({ apiKey: current })),
        model: value.imageModel,
      }
    }),
    platform: { id: 'dsh', name: 'DSH', version },
    config,
    logger: loggerAdapter(host.logger, config),
    storage: storageAdapter(host.storage),
    dispose: host.dispose?.bind(host),
  })
  return {
    ...app,
    prompt: { text: commonPrompt, version },
    adapter: toolAdapter(app.tools, host.storage, host.attachments),
    testConnection: () => app.runtime.testConnection(),
  }
}
