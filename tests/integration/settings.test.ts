import { test, expect, vi } from 'vitest'
import { runInNewContext } from 'node:vm'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'

test('DSH 设置包使用宿主插槽，默认共用密钥、分开填写，保存后不回显', async () => {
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
  const confirm = vi.fn(() => false)
  window.confirm = confirm
  const request = vi.fn(async (_url: URL, init: RequestInit) => {
    const { action, value } = JSON.parse(String(init.body))
    return Response.json({
      configured: action !== 'reset',
      saved: action === 'save' || action === 'reset',
      message: '',
      value,
      canReset: true,
      latest: '9.9.9',
    })
  })
  const load = vi.fn()
  try {
    window.__ModuleLoader__ = { load }
    runInNewContext(readFileSync('dist/dsh/client.js', 'utf8'), {
      window,
      document: window.document,
      location: window.location,
      fetch: request,
      URL,
    })
    const client = load.mock.calls[0][0].factory(require)
    const register = vi.fn()
    const manager = {
      listBundles: vi.fn(async () => [
        {
          name: 'dsh-metaontic-media',
          installed: true,
          source: 'dsh-metaontic-media',
          version: JSON.parse(readFileSync('package.json', 'utf8')).version,
        },
      ]),
      updateBundle: vi.fn(async () => ({ ok: true })),
    }
    client.apply({
      get: () => manager,
      slots: { inject: (_: string, setup: () => void) => setup(), register },
    })
    expect(register.mock.calls[0][0]).toEqual({
      name: 'plugins.bundle.config',
      key: 'dsh-metaontic-media',
    })
    await act(async () => root.render(createElement(register.mock.calls[0][1])))
    const inputs = window.document.querySelectorAll('input[type=password]')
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
    const button = (name: string) =>
      window.document.querySelector('[data-action="' + name + '"]')
    const field = (name: string) =>
      window.document.querySelector('[data-field="' + name + '"]')
    expect(field('versionCurrent').textContent).toContain(
      JSON.parse(readFileSync('package.json', 'utf8')).version,
    )
    expect(field('model').disabled).toBe(false)
    for (const inactive of [
      'mergeMode',
      'seamTrimSeconds',
      'ffmpegBinary',
      'ffprobeBinary',
      'pollIntervalMs',
      'maxWaitMs',
      'watermark',
      'generateAudio',
      'ratio',
    ])
      expect(field(inactive)).toBeNull()
    expect(window.document.querySelectorAll('.mom-model-card')).toHaveLength(3)
    expect(field('sidebarAssistantEnabled')).toBeNull()
    expect(button('check-connection').disabled).toBe(true)
    await act(async () => button('toggle-metaonticApiKey').click())
    expect(input.type).toBe('text')
    await act(async () =>
      input.dispatchEvent(
        new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
      ),
    )
    expect(input.value).toBe('')
    expect(input.type).toBe('password')
    expect(button('save')).toBeNull()
    expect(button('check-connection').disabled).toBe(false)
    expect(request).toHaveBeenCalledTimes(1)
    await act(async () => {
      Object.getOwnPropertyDescriptor(
        window.HTMLInputElement.prototype,
        'value',
      )?.set?.call(input, key)
      input.dispatchEvent(new window.Event('input', { bubbles: true }))
    })
    await act(async () => button('save').click())
    expect(input.value).toBe('')
    expect(input.type).toBe('password')
    expect(window.document.body.textContent).not.toContain(key)
    expect(
      JSON.parse(String(request.mock.calls.at(-1)?.[1].body)).keys,
    ).toEqual({ apiKey: key })
    await act(async () => field('imageUseVideoKey').click())
    expect(
      window.document.querySelectorAll('input[type=password]'),
    ).toHaveLength(3)
    expect(
      button('check-connection').closest('[data-group]').dataset.group,
    ).toBe('text-model')
    expect(field('model').disabled).toBe(false)
    await act(async () => button('reset').click())
    expect(confirm).toHaveBeenCalledOnce()
    expect(field('imageUseVideoKey').checked).toBe(false)
    confirm.mockReturnValue(true)
    await act(async () => button('reset').click())
    expect(field('imageUseVideoKey').checked).toBe(true)
    await act(async () => button('update-check').click())
    expect(window.document.body.textContent).toContain('发现新版本')
    confirm.mockReturnValue(false)
    await act(async () => button('update-online').click())
    expect(manager.updateBundle).not.toHaveBeenCalled()
    confirm.mockReturnValue(true)
    await act(async () => button('update-online').click())
    expect(manager.updateBundle).toHaveBeenCalledOnce()
    expect(button('update-online').disabled).toBe(true)
  } finally {
    await act(async () => root.unmount())
    dom.window.close()
    vi.unstubAllGlobals()
  }
})

test('DSH 原生标题与操作栏使用同一份图标，样式仅限当前插件', () => {
  const read = (file: string) => readFileSync('dist/dsh/' + file, 'utf8')
  const pkg = JSON.parse(read('package.json'))
  expect(pkg.exports['./icon']).toBe('./icon.svg')
  expect(pkg.exports['./locale/*.json']).toBe('./locale/*.json')
  for (const lang of ['zh', 'en'])
    expect(JSON.parse(read('locale/' + lang + '.json')).meta.title).toBe(
      lang === 'zh' ? 'MetaOntic媒体创作助手' : 'MetaOntic Media',
    )
  const icon = read('icon.svg')
  expect(Buffer.byteLength(icon)).toBeLessThanOrEqual(256 * 1024)
  expect(icon).toContain('<svg')
  expect(read('client.js')).toContain(
    'data:image/svg+xml;base64,' + Buffer.from(icon).toString('base64'),
  )
  expect(read('client.js')).toContain(
    '[data-plugin-detail="dsh-metaontic-media"]',
  )
})
