import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { connectorOutput } from '../build/products.mjs'
const app = resolve('apps/workbuddy/connectors/metaontic-ai')
const schema = JSON.parse(
  readFileSync(resolve(app, 'token-schema.json'), 'utf8'),
)
if (
  !schema.title ||
  !schema.description ||
  !schema.fields?.length ||
  schema.fields.some(
    (f) =>
      !['text', 'password'].includes(f.type) ||
      !f.key ||
      !f.label ||
      typeof f.required !== 'boolean',
  )
)
  throw Error('token-schema.json 字段无效')
const preview = resolve('.preview/workbuddy')
mkdirSync(preview, { recursive: true })
const output = resolve(preview, 'index.html')
const template = readFileSync(new URL('form.html', import.meta.url), 'utf8')
// 对嵌入的 JSON 转义，避免字段描述闭合 script。绝不将默认凭证放入预览。
const data = JSON.stringify(schema, (k, v) =>
  k === 'defaultValue' ? undefined : v,
).replaceAll('<', '\\u003c')
writeFileSync(
  output,
  template.replace('__TOKEN_SCHEMA__', () => data),
)
const built = connectorOutput()
console.log('项目', process.cwd())
console.log('模拟预览（浏览器打开）', pathToFileURL(output).href)
console.log(
  '连接器配置',
  resolve(app, 'connector-meta.json'),
  '凭证表单',
  resolve(app, 'token-schema.json'),
)
console.log(
  '构建目录',
  built,
  existsSync(resolve(built, 'index.js')) ? '已有运行时' : '请先构建',
)
const config = JSON.parse(
  readFileSync(
    new URL(
      '../../apps/workbuddy/connectors/metaontic-ai/mcp.json',
      import.meta.url,
    ),
    'utf8',
  ),
)
const service = config.mcpServers['metaontic-ai']
service.command = process.execPath
delete service.env
service.args = [resolve('dist/mcp/index.js')]
writeFileSync(
  resolve(preview, 'mcp.json'),
  JSON.stringify(config, null, 2) + '\n',
)
console.log(
  '自定义连接器配置',
  resolve(preview, 'mcp.json'),
  JSON.stringify(config, null, 2),
)
