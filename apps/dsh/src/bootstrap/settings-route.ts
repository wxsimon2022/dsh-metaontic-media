import type { IncomingMessage, ServerResponse } from 'node:http'
import { settingsAction, type Credentials } from '../adapters/credentials.js'
import { settingsPath } from '../settings.js'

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
  credentials: Credentials
  webServer: { register(route: Route): () => void }
  effect(setup: () => () => void): void
}
export const inject = ['credentials', 'webServer']
export function apply(ctx: Host) {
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
          const { action, apiKey } = JSON.parse(body)
          if (
            !['status', 'test', 'save'].includes(action) ||
            (apiKey !== undefined && typeof apiKey !== 'string')
          )
            return fail(400)
          const result = await settingsAction(ctx.credentials, action, apiKey)
          res.end(JSON.stringify(result))
        } catch {
          fail(500)
        }
      },
    }),
  )
}
