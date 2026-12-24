import {
  openPreferences,
  type SettingsStorage,
} from '../adapters/preferences.js'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { settingsAction, type Credentials } from '../adapters/credentials.js'
import { settingsPath, defaults, migratePreferences } from '../settings.js'

interface Route {
  kind: 'exact'
  path: string
  auth: 'required'
  handler(
    req: IncomingMessage,
    res: ServerResponse,
    peer?: { principal: { kind: string }; signal: AbortSignal },
  ): Promise<void>
}
interface Host {
  storage?: SettingsStorage
  credentials: Credentials
  webServer: { register(route: Route): () => void }
  effect(setup: () => () => void): void
}
export const inject = [
  'credentials',
  'webServer',
  'storage',
  'storage.backend.json',
]
export function apply(ctx: Host) {
  let unit: ReturnType<typeof openPreferences> | undefined
  ctx.effect(() => () => {
    void unit?.then((db) => db.close())
  })
  let writing = false
  ctx.effect(() =>
    ctx.webServer.register({
      kind: 'exact',
      path: settingsPath,
      auth: 'required',
      async handler(req, res, peer) {
        res.setHeader('Cache-Control', 'no-store')
        res.setHeader('Content-Type', 'application/json; charset=utf-8')
        const fail = (status: number) => {
          res.statusCode = status
          res.end('{}')
        }
        if (peer?.principal?.kind !== 'owner' || peer.signal.aborted)
          return fail(403)
        if (
          req.method !== 'POST' ||
          req.headers['content-type'] !== 'application/json' ||
          req.headers['x-metaontic-settings'] !== '1' ||
          (req.headers['sec-fetch-site'] &&
            req.headers['sec-fetch-site'] !== 'same-origin')
        )
          return fail(400)
        try {
          let body = ''
          req.setEncoding('utf8')
          for await (const chunk of req) {
            body += chunk
            if (body.length > 8192) return fail(413)
          }
          const { action, apiKey, value, keys } = JSON.parse(body)
          if (
            !['status', 'test', 'save', 'reset', 'update'].includes(action) ||
            (apiKey !== undefined &&
              (action !== 'save' || typeof apiKey !== 'string'))
          )
            return fail(400)
          if (
            action === 'save' &&
            (!value || !keys || Array.isArray(keys) || typeof keys !== 'object')
          )
            return fail(400)
          if (!ctx.storage) return fail(503)
          const db = await (unit ??= openPreferences(ctx.storage))
          const modify = action === 'save' || action === 'reset'
          if (writing) return fail(409)
          if (modify) writing = true
          try {
            const result = await settingsAction(
              ctx.credentials,
              action,
              undefined,
              db,
              action === 'save' ? { value, keys } : undefined,
            )
            res.end(JSON.stringify(result))
          } finally {
            if (modify) writing = false
          }
        } catch {
          fail(500)
        }
      },
    }),
  )
  async function saveModel(type: 'image' | 'video', model: string | null) {
    if (writing || !ctx.storage) throw Error('设置不可写')
    writing = true
    try {
      const db = await (unit ??= openPreferences(ctx.storage))
      const previous = (await db.loadAll()).global
      const { value, message } = migratePreferences(
        previous
          ? {
              ...previous,
              imageModel: defaults.imageModel,
              model: defaults.model,
            }
          : previous,
      )
      if (message) throw Error('配置无效')
      await db.setGlobal({
        ...value,
        ...previous,
        schemaVersion: defaults.schemaVersion,
        ...(type === 'image'
          ? {
              imageModel: model ?? defaults.imageModel,
              imageModelExplicit: model !== null,
            }
          : {
              model: model ?? defaults.model,
              videoModelExplicit: model !== null,
            }),
      })
    } finally {
      writing = false
    }
  }
  return {
    saveImageModel: (model: string | null) => saveModel('image', model),
    saveVideoModel: (model: string | null) => saveModel('video', model),
    preferences: async () => {
      if (!ctx.storage) return
      const db = await (unit ??= openPreferences(ctx.storage))
      return (await db.loadAll()).global
    },
  }
}
