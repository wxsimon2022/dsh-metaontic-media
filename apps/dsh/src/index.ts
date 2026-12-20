import { imageSaver } from '@metaontic/media-shared'
import { mkdir, writeFile as writeImage } from 'node:fs/promises'
import { join } from 'node:path'
import { homedir } from 'node:os'
import { memoryStorage } from './adapters/storage-adapter.js'
import { createDshApp } from './bootstrap/create-app.js'
import {
  apply as settings,
  inject as services,
} from './bootstrap/settings-route.js'
import type { NativeTool } from './adapters/tools.js'
export * from './bootstrap/create-app.js'
export const inject = [...services, 'tools']

export async function apply(
  ctx: Parameters<typeof settings>[0] & {
    tools: { register(tool: NativeTool): () => void }
  },
) {
  const preferences = settings(ctx)
  const app = await createDshApp({
    credentials: ctx.credentials,
    logger: console,
    preferences,
    storage: {
      ...memoryStorage(),
      saveImage: imageSaver(join(homedir(), '.metaontic-media', 'images'), {
        mkdir,
        writeFile: writeImage,
        join,
      }),
    },
  })
  ctx.effect(() => () => {
    void app.dispose()
  })
  for (const tool of app.adapter.list()) ctx.tools.register(tool)
}
