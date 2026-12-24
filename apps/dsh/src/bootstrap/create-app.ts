import { defaults, migratePreferences, type Preferences } from '../settings.js'
import { commonPrompt } from '@metaontic/media-prompts'
import { toolAdapter } from '../adapters/tools.js'
import { resolveCredential, type Credentials } from '../adapters/credentials.js'
import { MediaError } from '@metaontic/media-shared'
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
import type {
  RuntimeConfig,
  CredentialProvider,
  Logger,
  StorageProvider,
} from '@metaontic/media-contracts'
export interface DshHost {
  attachments?: import('../adapters/tools.js').Attachments
  readConfig?(): RuntimeConfig
  saveImageModel?(model: string | null): Promise<void>
  saveVideoModel?(model: string | null): Promise<void>
  preferences?(): Promise<Preferences | undefined>
  credentials?: Credentials
  logger: Logger
  storage: StorageProvider
  dispose?(): void | Promise<void>
}
export async function createDshApp(host: DshHost) {
  const config = configAdapter(() =>
    host.credentials ? {} : (host.readConfig?.() ?? {}),
  )
  async function preferences() {
    try {
      const raw = await host.preferences?.()
      // 型号失效不应影响凭证选择或阻止用户修复偏好。
      const result = migratePreferences(
        raw
          ? { ...raw, imageModel: defaults.imageModel, model: defaults.model }
          : raw,
      )
      if (result.message) throw new MediaError('INVALID_CONFIG')
      return {
        ...result.value,
        model: raw?.model === undefined ? defaults.model : raw.model,
        imageModel:
          raw?.imageModel === undefined ? defaults.imageModel : raw.imageModel,
      }
    } catch {
      throw new MediaError('INVALID_CONFIG')
    }
  }
  const credentials: CredentialProvider = {
    async resolve(capability) {
      const value = await preferences()
      if (host.credentials)
        return resolveCredential(host.credentials, value, capability)
      if (!value.imageUseVideoKey && capability !== 'video') return undefined
      return config.read().apiKey
    },
  }
  const app = await createMediaApp({
    preferences: {
      async readImageModel() {
        const value = await preferences()
        return value.imageModelExplicit ||
          value.imageModel !== defaults.imageModel
          ? value.imageModel
          : null
      },
      async readVideoModel() {
        const value = await preferences()
        return value.videoModelExplicit || value.model !== defaults.model
          ? value.model
          : null
      },
      async setVideoModel(model) {
        if (!host.saveVideoModel) throw Error()
        await host.saveVideoModel(model)
      },
      async setImageModel(model) {
        if (!host.saveImageModel) throw Error()
        await host.saveImageModel(model)
      },
    },
    credentials,
    client: { testConnection },
    videoClient: createVideoClient(async () => ({ config, credentials })),
    imageClient: createImageClient(async () => ({
      config,
      credentials,
    })),
    platform: {
      id: 'dsh',
      packageName: 'dsh-metaontic-media',
      name: 'DSH',
      version,
    },
    config,
    logger: loggerAdapter(host.logger, config, !!host.credentials),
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
