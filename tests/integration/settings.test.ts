import { test, expect, vi } from 'vitest'
import { runInNewContext } from 'node:vm'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'

test('DSH 设置包使用宿主插槽，仅一个密码字段，保存后不回显', async () => {
  const require = createRequire(import.meta.url)
  const { JSDOM } = require('jsdom')
  const dom = new JSDOM('<main></main>', { url: 'https://localhost/' })
  const { window } = dom
  vi.stubGlobal('window', window)
  vi.stubGlobal('document', window.document)
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const { createRoot } = require('react-dom/client')
  const { act, createElement } = require('react')
  const root = createRoot(window.document.querySelector('main'))
  const request = vi.fn(async () =>
    Response.json({ configured: true, saved: true, message: '已保存' }),
  )
  const load = vi.fn()
  try {
    runInNewContext(readFileSync('dist/dsh/client.js', 'utf8'), {
      window: { __ModuleLoader__: { load } },
      document: window.document,
      location: window.location,
      fetch: request,
      URL,
    })
    const client = load.mock.calls[0][0].factory(require)
    const register = vi.fn()
    client.apply({
      slots: { inject: (_: string, setup: () => void) => setup(), register },
    })
    expect(register.mock.calls[0][0]).toEqual({
      name: 'plugins.bundle.config',
      key: 'dsh-metaontic-media',
    })
    await act(async () => root.render(createElement(register.mock.calls[0][1])))
    const inputs = window.document.querySelectorAll('input')
    expect(inputs).toHaveLength(1)
    const input = inputs[0]
    expect(input.type).toBe('password')
    expect(input.name).toBe('apiKey')
    const key = randomUUID()
    await act(async () => {
      Object.getOwnPropertyDescriptor(
        window.HTMLInputElement.prototype,
        'value',
      )?.set?.call(input, key)
      input.dispatchEvent(new window.Event('input', { bubbles: true }))
    })
    const buttons = window.document.querySelectorAll('button')
    await act(async () => buttons[0].click())
    expect(input.type).toBe('text')
    await act(async () => buttons[3].click())
    expect(input.value).toBe('')
    expect(input.type).toBe('password')
    expect(buttons[2].disabled).toBe(true)
    expect(buttons[1].disabled).toBe(false)
    expect(request).toHaveBeenCalledTimes(1)
    await act(async () => {
      Object.getOwnPropertyDescriptor(
        window.HTMLInputElement.prototype,
        'value',
      )?.set?.call(input, key)
      input.dispatchEvent(new window.Event('input', { bubbles: true }))
    })
    await act(async () => buttons[2].click())
    expect(input.value).toBe('')
    expect(input.type).toBe('password')
    expect(window.document.body.textContent).not.toContain(key)
  } finally {
    await act(async () => root.unmount())
    dom.window.close()
    vi.unstubAllGlobals()
  }
})
