import assert from 'node:assert/strict'
// 只在独立测试进程中提供本地能力，避免启动真实宿主。
import { randomUUID } from 'node:crypto'
import { pathToFileURL } from 'node:url'
const entry = await import(pathToFileURL(process.argv[3] ?? 'main.mjs').href)
const key = randomUUID()
const logger = {
  debug: console.error,
  info: console.error,
  warn: console.error,
  error: console.error,
}
const files = new Map()
const storage = {
  async read(p) {
    return files.get(p)
  },
  async write(p, data) {
    files.set(p, data)
  },
  async exists(p) {
    return files.has(p)
  },
  async remove(p) {
    files.delete(p)
  },
}
const app =
  process.argv[2] === 'dsh'
    ? await entry.createDshApp({
        logger,
        storage,
        readConfig: () => ({ apiKey: key }),
      })
    : await entry.createWorkBuddyApp({
        env: { METAONTIC_API_KEY: key },
      })
const tool = app.adapter.list().find((t) => t.name === 'media_health_check')
const health = tool.execute
  ? await tool.execute({})
  : (await app.adapter.call(tool.name, {})).structuredContent
if (tool.execute)
  assert.deepEqual(JSON.parse(tool.output.render({}, health)[0].text), health)
assert(app.prompt.text.trim() && !app.prompt.text.includes(key))
await app.dispose()
const after = await app.tools.execute('media_health_check', {})
console.log(JSON.stringify({ health, status: app.runtime.getStatus(), after }))
