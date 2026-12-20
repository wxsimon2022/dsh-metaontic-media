import { createWorkBuddyApp } from '../index.js'
import { healthCheck } from '@metaontic/media-tools'
import { toMediaError } from '@metaontic/media-shared'

// 只执行本地健康检查，不接收命令行密钥或任意工具名。
async function main() {
  const app = await createWorkBuddyApp()
  try {
    return await app.tools.execute(healthCheck.name, {})
  } finally {
    await app.dispose()
  }
}
const result = await main().catch((error) => ({
  success: false,
  error: toMediaError(error, 'TOOL_EXECUTION_FAILED').toJSON(),
}))
console.log(JSON.stringify(result))
if (!result.success) process.exitCode = 1
