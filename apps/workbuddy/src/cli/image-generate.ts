import { createWorkBuddyApp } from '../index.js'
import { imageGenerateTool } from '@metaontic/media-tools'
import { MediaError, toMediaError } from '@metaontic/media-shared'

async function main() {
  let input: unknown
  try {
    let json = ''
    process.stdin.setEncoding('utf8')
    for await (const chunk of process.stdin) {
      json += chunk
      if (json.length > 1024 * 1024) throw new Error()
    }
    input = JSON.parse(json)
  } catch {
    throw new MediaError('INVALID_ARGUMENT')
  }
  const app = await createWorkBuddyApp()
  try {
    const result = await app.tools.execute(imageGenerateTool.name, input)
    if (!result.success && result.error.code === 'CONFIG_MISSING')
      result.error.message =
        '请在本机为技能进程配置 METAONTIC_API_KEY 并重启。不要把密钥发送到聊天窗口。'
    if (result.success && result.data && typeof result.data === 'object') {
      const copy = JSON.parse(JSON.stringify(result)) as {
        success: true
        data: { images?: Array<{ path?: string }>; [key: string]: unknown }
      }
      for (const image of copy.data.images ?? []) delete image.path
      return copy
    }
    return result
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
