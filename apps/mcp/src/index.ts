import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createMcpServer } from './server.js'

const packagePath = join(dirname(fileURLToPath(import.meta.url)), '../package.json')
const { version } = JSON.parse(readFileSync(packagePath, 'utf8')) as {
  version: string
}
const service = await createMcpServer({ version })
let closing = false
async function close() {
  if (closing) return
  closing = true
  try {
    await service.close()
  } catch {
    process.stderr.write('MCP 服务关闭失败\n')
  }
}
process.once('SIGINT', () => void close())
process.once('SIGTERM', () => void close())
try {
  await service.start()
  process.stdin.once('end', () => void close())
} catch {
  process.stderr.write('MCP 服务启动失败\n')
  await close()
  process.exitCode = 1
}
