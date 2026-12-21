import { version } from '../../../package.json'
import { createMcpServer } from './server.js'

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
