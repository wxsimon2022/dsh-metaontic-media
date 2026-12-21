import { storageAdapter } from './adapters/storage.js'
import { createDshApp } from './bootstrap/create-app.js'
import {
  apply as settings,
  inject as services,
} from './bootstrap/settings-route.js'
import type { NativeTool } from './adapters/tools.js'
export * from './bootstrap/create-app.js'
export const inject = [...services, 'tools', 'attachments']

export async function apply(
  ctx: Parameters<typeof settings>[0] & {
    attachments?: import('./adapters/tools.js').Attachments
    tools: { register(tool: NativeTool): () => void }
  },
) {
  const preferences = settings(ctx)
  const app = await createDshApp({
    attachments: ctx.attachments,
    credentials: ctx.credentials,
    logger: console,
    ...preferences,
    storage: storageAdapter(),
  })
  ctx.effect(() => () => {
    void app.dispose()
  })
  for (const tool of app.adapter.list()) ctx.tools.register(tool)
}
