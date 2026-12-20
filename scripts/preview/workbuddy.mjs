import {
  mkdirSync,
  readFileSync,
  writeFileSync,
  existsSync,
  globSync,
} from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
const app = resolve('apps/workbuddy')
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
const built = resolve('dist/workbuddy')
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
console.log(
  'Skill 目录',
  resolve(app, 'skills'),
  globSync('apps/workbuddy/skills/*/SKILL.md').length
    ? '有本地技能'
    : '尚无 Skill',
)
console.log(
  'MCP Server 入口路径：暂无。index.js 只导出运行时工厂，当前不可连接，未生成 mcp.json。',
)
console.log('未来 stdio 配置示例（占位符不可执行，不填真实密钥）')
console.log(
  JSON.stringify(
    {
      mcpServers: {
        'metaontic-media': {
          type: 'stdio',
          command: process.execPath,
          args: ['<实现后替换为 MCP Server 绝对路径>'],
          env: { METAONTIC_API_KEY: '${METAONTIC_API_KEY}' },
        },
      },
    },
    null,
    2,
  ),
)
console.log(
  '实现 MCP 后：专家·技能·连接器 → 连接器 → 自定义连接器，配置本地 stdio 命令并核对工具发现。技能 → 添加技能 → 上传技能。改动后刷新模拟页，已有进程需重新启动。',
)
