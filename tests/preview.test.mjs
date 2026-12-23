import { expect, test } from 'vitest'
import { JSDOM } from 'jsdom'
import { execFileSync } from 'node:child_process'
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
  rmSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
test('模拟预览直接读取 schema，支持帮助、两种字段、必填及清空', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'preview-'))
  try {
    const schema = JSON.parse(
      readFileSync(
        'apps/workbuddy/connectors/metaontic-ai/token-schema.json',
        'utf8',
      ),
    )
    expect(schema.fields).toHaveLength(1)
    expect(schema.fields[0]).toMatchObject({
      key: 'METAONTIC_API_KEY',
      type: 'password',
      required: true,
    })
    schema.fields.push({
      key: 'sample',
      label: '测试',
      type: 'text',
      required: false,
    })
    schema.docUrl = 'https://example.invalid/help'
    schema.docLabel = '查看帮助'
    schema.description = '</script><script>window.injection=true</script>'
    mkdirSync(join(cwd, 'apps/workbuddy/connectors/metaontic-ai'), {
      recursive: true,
    })
    writeFileSync(
      join(cwd, 'apps/workbuddy/connectors/metaontic-ai/token-schema.json'),
      JSON.stringify(schema),
    )
    execFileSync(process.execPath, [resolve('scripts/preview/workbuddy.mjs')], {
      cwd,
    })
    const dom = new JSDOM(
      readFileSync(join(cwd, '.preview/workbuddy/index.html'), 'utf8'),
      { runScripts: 'dangerously', url: 'https://localhost/' },
    )
    const { document } = dom.window
    expect(dom.window.injection).toBeUndefined()
    expect(document.querySelector('a').href).toBe(schema.docUrl)
    expect(document.querySelector('h1').textContent).toBe(schema.title)
    const [password, text] = document.querySelectorAll('input')
    expect(password.type).toBe('password')
    expect(text.type).toBe('text')
    expect(document.querySelector('form').checkValidity()).toBe(false)
    password.value = 'sample'
    document.querySelector('button').click()
    expect(password.value).toBe('')
    expect(document.querySelector('output').textContent).toContain('未验证连接')
    expect(dom.window.localStorage.length).toBe(0)
    dom.window.close()
  } finally {
    rmSync(cwd, { recursive: true, force: true })
  }
})
