import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js'
import { educationTools } from '@metaontic/media-tools'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { mkdir, writeFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { unischool } from './unischool.js'
const browser = unischool()
const tools = educationTools(browser, async (json) => {
  const dir = join(homedir(), 'MetaOntic', 'lessons')
  await mkdir(dir, { recursive: true, mode: 0o700 })
  const file = join(dir, randomUUID() + '.json')
  await writeFile(file, json, { flag: 'wx', mode: 0o600 })
  return file
})
const server = new Server(
  { name: 'metaontic-education-mcp', version: '__EDUCATION_VERSION__' },
  { capabilities: { tools: {} } },
)
server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: tools.map(({ name, description, inputSchema }) => ({
    name,
    description,
    inputSchema,
  })),
}))
let busy = false
server.setRequestHandler(CallToolRequestSchema, async ({ params }) => {
  const tool = tools.find((t) => t.name === params.name)
  const fail = (text: string) => ({
    isError: true,
    content: [{ type: 'text' as const, text }],
  })
  if (!tool || busy) return fail('未知工具或上次操作尚未结束。')
  busy = true
  try {
    const value = await tool.execute(params.arguments ?? {})
    const { jpeg, ...data } = value as Record<string, unknown>
    return {
      content: [
        { type: 'text' as const, text: JSON.stringify(data) },
        ...(typeof jpeg === 'string'
          ? [{ type: 'image' as const, data: jpeg, mimeType: 'image/jpeg' }]
          : []),
      ],
    }
  } catch {
    return fail(
      '请核对参数、Chrome 安装、登录及当前课程。已有采样请查状态，切换前导出并关闭。无字幕可改用附件。',
    )
  } finally {
    busy = false
  }
})
server.onclose = () => {
  void tools.find((t) => t.name === 'education_platform_close')!.execute({})
}
await server.connect(new StdioServerTransport())
process.once('SIGINT', () => void server.close())
process.once('SIGTERM', () => void server.close())
