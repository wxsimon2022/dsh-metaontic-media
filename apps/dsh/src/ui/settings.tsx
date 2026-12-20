import { useState, useEffect } from 'react'
import {
  settingsPath,
  type SettingsAction,
  type SettingsResponse,
} from '../settings.js'

async function request(
  action: SettingsAction,
  apiKey?: string,
): Promise<SettingsResponse> {
  const url = new URL(settingsPath.slice(1), document.baseURI)
  if (url.origin !== location.origin) throw Error()
  const response = await fetch(url, {
    method: 'POST',
    mode: 'same-origin',
    redirect: 'error',
    cache: 'no-store',
    headers: {
      'Content-Type': 'application/json',
      'X-MetaOntic-Settings': '1',
    },
    body: JSON.stringify({ action, apiKey }),
  })
  if (!response.ok) throw Error()
  return response.json()
}

export function Settings() {
  const [draft, setDraft] = useState('')
  const [visible, setVisible] = useState(false)
  const [pending, setPending] = useState<SettingsAction | null>('status')
  const busy = pending !== null
  const [readFailed, setReadFailed] = useState(false)
  const [state, setState] = useState<SettingsResponse>({
    configured: false,
    message: '',
  })
  useEffect(() => {
    let active = true
    request('status')
      .then((result) => {
        if (active) setState(result)
      })
      .catch(() => {
        if (active) {
          setReadFailed(true)
          setState({ configured: false, message: '无法读取宿主凭证状态。' })
        }
      })
      .finally(() => {
        if (active) setPending(null)
      })
    return () => {
      active = false
    }
  }, [])
  async function run(action: 'test' | 'save') {
    setPending(action)
    try {
      const result = await request(action, draft)
      setReadFailed(false)
      setState(result)
      if (result.saved) {
        setDraft('')
        setVisible(false)
      }
    } catch {
      setState({
        ...state,
        message: action === 'save' ? '保存设置失败，请重试。' : '网络连接失败',
      })
    } finally {
      setPending(null)
    }
  }
  const dirty = Boolean(draft.trim())
  function reset() {
    setDraft('')
    setVisible(false)
    setState({
      configured: state.configured,
      message: '已撤销输入，保存的设置未更改。',
    })
  }
  return (
    <form
      className="mom-settings"
      onSubmit={(event) => {
        event.preventDefault()
        if (!busy && dirty) void run('save')
      }}
    >
      <style>{`
 .mom-settings{display:grid;gap:14px;max-width:720px;font-size:14px;line-height:1.5;--edge:color-mix(in srgb,currentColor 18%,transparent)}
 .mom-settings .mom-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
 .mom-settings input,.mom-settings button{font:inherit;color:inherit;border:1px solid var(--edge);border-radius:8px;background:transparent;padding:7px 12px}
 .mom-settings input{flex:1 1 230px;min-width:0}
 .mom-settings button:enabled{cursor:pointer}
 .mom-settings button:enabled:hover{background-color:color-mix(in srgb,currentColor 8%,transparent)}
 .mom-settings button:disabled{opacity:.5}
 .mom-settings button[type=submit]{background:#315dcc;color:white;border-color:transparent}
 .mom-settings button[type=submit]:enabled:hover{background:#254bad}
 .mom-settings small{opacity:.76;font-size:12px}
 .mom-settings footer{border-top:1px solid var(--edge);padding-top:14px;justify-content:flex-end}
 `}</style>
      <header className="mom-row">
        <strong style={{ fontSize: 16, flex: 1 }}>连接设置</strong>
        <small>
          {pending === 'status'
            ? '读取中…'
            : state.configured
              ? '已配置'
              : readFailed
                ? '状态未知'
                : '未配置'}
        </small>
      </header>
      <label htmlFor="apiKey">MetaOntic AI API 密钥 *</label>
      <div className="mom-row">
        <input
          id="apiKey"
          name="apiKey"
          type={visible ? 'text' : 'password'}
          required={!state.configured}
          aria-required="true"
          aria-describedby="apiKeyHelp"
          autoComplete="new-password"
          spellCheck={false}
          disabled={busy}
          placeholder={
            state.configured ? '已保存，输入新密钥可替换' : '请输入 API 密钥'
          }
          value={draft}
          onChange={(e) => {
            setDraft(e.currentTarget.value)
            setState({ ...state, message: '' })
          }}
        />
        <button
          type="button"
          disabled={busy || !draft}
          aria-pressed={visible}
          onClick={() => setVisible(!visible)}
        >
          {visible ? '隐藏密钥' : '显示密钥'}
        </button>

        <button
          type="button"
          disabled={busy || (!dirty && !state.configured)}
          onClick={() => void run('test')}
        >
          {pending === 'test' ? '测试中…' : '测试连接'}
        </button>
      </div>
      <small id="apiKeyHelp">
        图片和视频生成共用此密钥。测试连接不会保存更改。
      </small>
      <footer className="mom-row">
        <span role="status" style={{ flex: '1 1 180px' }}>
          {busy ? '' : state.message || (dirty ? '有未保存的更改' : '')}
        </span>
        <button type="submit" disabled={busy || !dirty}>
          {pending === 'save' ? '保存中…' : '保存设置'}
        </button>
        <button type="button" disabled={busy || !draft} onClick={reset}>
          撤销更改
        </button>
      </footer>
    </form>
  )
}

interface Client {
  slots: {
    inject(key: string, setup: () => () => void): void
    register(
      options: { name: string; key: string },
      component: typeof Settings,
    ): () => void
  }
}
export const inject = ['slots']
export function apply(ctx: Client) {
  const name = 'plugins.bundle.config'
  ctx.slots.inject(name, () =>
    ctx.slots.register({ name, key: 'dsh-metaontic-media' }, Settings),
  )
}
