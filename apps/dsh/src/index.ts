import { storageAdapter } from './adapters/storage.js'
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
    storage: storageAdapter(),
  })
  ctx.effect(() => () => {
    void app.dispose()
  })
  for (const tool of app.adapter.list()) ctx.tools.register(tool)
}
