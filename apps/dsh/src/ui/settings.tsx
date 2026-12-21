import { imageRegistry, enabledOperations } from '@metaontic/media-shared'
import { useState, useEffect } from 'react'
import {
  settingsPath,
  type SettingsAction,
  type SettingsResponse,
} from '../settings.js'

export async function request(
  action: SettingsAction,
  changes?: { keys: Keys; value: Preferences },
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
    body: JSON.stringify({ action, ...changes }),
  })
  if (!response.ok) throw Error()
  return response.json()
}

import { settingsCss } from './theme.js'
import {
  choices,
  defaults,
  invalidSettings,
  type Keys,
  type Preferences,
  type Secret,
} from '../settings.js'
declare const __MEDIA_VERSION__: string

// 仅在当前 DSH 界面本地保存随机标识，不读取机器信息或上传。
function deviceLabel() {
  try {
    const key = 'dsh-metaontic-media.device'
    const existing = window.localStorage.getItem(key)
    if (existing && /^dsh-[a-f0-9]{12}$/.test(existing)) return existing
    const id =
      'dsh-' + window.crypto.randomUUID().replaceAll('-', '').slice(0, 12)
    window.localStorage.setItem(key, id)
    return id
  } catch {
    return ''
  }
}
type Bundle = {
  name: string
  version: string
  installed: boolean
  source: string
  error?: unknown
}
interface Manager {
  listBundles(
    options: Record<string, never>,
  ): Promise<Bundle[] | { ok: boolean; value?: Bundle[] }>
  updateBundle(
    name: string,
    target: string,
    options: { registry: string; requestId: string },
  ): Promise<{ ok: boolean }>
}
const packageName = 'dsh-metaontic-media'
function VersionCard({ client }: { client?: Client }) {
  const [target, setTarget] = useState('')
  const [installing, setInstalling] = useState(false)
  const [tried, setTried] = useState(false)
  async function install() {
    if (
      !target ||
      installing ||
      tried ||
      !window.confirm('确认将 MetaOntic媒体创作助手 更新至 v' + target + '？')
    )
      return
    setInstalling(true)
    try {
      const manager = client?.get?.('remote.pluginManager') as
        Manager | undefined
      if (!manager?.listBundles || !manager.updateBundle) {
        setMessage('当前宿主不支持在线更新，请在插件管理中检查。')
        return
      }
      const result = await manager.listBundles({})
      const rows = Array.isArray(result)
        ? result
        : result.ok
          ? result.value
          : undefined
      const current = rows?.find(
        (item) => item.installed && item.name === packageName,
      )
      if (
        !current ||
        current.error ||
        !current.version ||
        !(
          current.source === packageName ||
          /^dsh-metaontic-media@[~^]?\d+\.\d+\.\d+$/.test(current.source)
        )
      ) {
        setMessage('无法确认 npm 安装来源，已停止更新。')
        return
      }
      if (target.localeCompare(current.version, 'en', { numeric: true }) <= 0) {
        setMessage('已安装此版本或更高版本，请重新加载插件。')
        return
      }
      setTried(true)
      const reply = await manager.updateBundle(packageName, target, {
        registry: 'https://registry.npmmirror.com',
        requestId: packageName + '-update-' + Date.now(),
      })
      setMessage(
        reply.ok
          ? '更新请求已提交，请在插件页核对生效状态。'
          : '未确认更新结果，请在插件页核对。',
      )
    } catch {
      setMessage('无法确认插件安装状态，请在插件页核对。')
    } finally {
      setInstalling(false)
    }
  }
  const [device] = useState(deviceLabel)
  const [copy, setCopy] = useState('复制')
  const [checking, setChecking] = useState(false)
  const [message, setMessage] = useState('')
  async function check() {
    setTarget('')
    setChecking(true)
    try {
      const { latest } = await request('update')
      if (!latest) throw Error()
      const newer =
        latest.localeCompare(__MEDIA_VERSION__, 'en', { numeric: true }) > 0
      if (newer) setTarget(latest)
      setMessage(
        (newer
          ? '发现新版本 v' + latest + '，请在 DSH 插件管理中更新。'
          : '当前已是最新版本。') +
          ' 检查时间 ' +
          new Date().toLocaleTimeString(),
      )
    } catch {
      setMessage('检查更新失败，请稍后重试。')
    } finally {
      setChecking(false)
    }
  }
  return (
    <div className="mom-card mom-version-card" data-field="version">
      <div className="mom-card-head">
        <span className="mom-card-title">插件版本</span>
        <div className="mom-version-identity">
          <span
            data-field="versionCurrent"
            className="mom-hint mom-current-version"
          >
            当前版本 v{__MEDIA_VERSION__}
          </span>
          <div
            className="mom-hint mom-device-label"
            data-field="deviceLabel"
            title="仅用于当前浏览器中的插件设置，不上传"
          >
            <span>设备ID</span>
            <code>{device || '暂不可用'}</code>
            {device && (
              <button
                type="button"
                data-action="copy-device-label"
                aria-live="polite"
                onClick={async () => {
                  try {
                    await window.navigator.clipboard.writeText(device)
                    setCopy('已复制')
                  } catch {
                    setCopy('请手动复制')
                  }
                }}
              >
                {copy}
              </button>
            )}
          </div>
        </div>
        <button
          type="button"
          data-action="update-check"
          className="mom-btn mom-btn-sm mom-trailing"
          disabled={checking || installing}
          onClick={() => void check()}
        >
          {checking ? '检查中…' : '检查更新'}
        </button>
      </div>
      <details data-field="releaseNotes">
        <summary>
          <span className="mom-card-title">
            v{__MEDIA_VERSION__} · 更新内容
          </span>
        </summary>
        <ul className="mom-hint">
          <li>支持插件凭证配置和连接验证。</li>
          <li>通过 media_health_check 检查本地运行状态。</li>
        </ul>
      </details>
      {target && (
        <button
          className="mom-btn mom-btn-primary mom-btn-sm mom-trailing"
          type="button"
          data-action="update-online"
          disabled={tried || installing}
          onClick={() => void install()}
        >
          {installing ? '更新中…' : '在线更新'}
        </button>
      )}
      {message && (
        <span className="mom-hint" role="status">
          {message}
        </span>
      )}
    </div>
  )
}

const labels: Record<keyof Preferences, string> = {
  schemaVersion: '设置格式版本',
  imageModelExplicit: '已指定图片模型',
  imageUseVideoKey: '视频 / 图片 / 文本模型共用 API密钥',
  model: '视频模型（尚未开放）',
  imageModel: '图片模型',
  textModel: '文本模型（写脚本）',
  ratio: '画面比例',
  generateAudio: '视频原生声音',
  watermark: '添加水印',
  mergeMode: '合并方式',
  seamTrimSeconds: '接缝裁剪秒数（如 0.5,0）',
  pollIntervalMs: '状态查询间隔（秒）',
  maxWaitMs: '单个任务最长等待时间（秒）',
  ffmpegBinary: 'ffmpeg 路径',
  ffprobeBinary: 'ffprobe 路径',
  usageStatsEnabled: '匿名诊断与使用统计',
  sidebarAssistantEnabled: '显示左侧视频创作助手',
}
const hints: Partial<typeof labels> = {
  model: '保留历史偏好，当前不能生成视频。',
  imageModel: '图片单独计费，生成结果需审核。',
  textModel:
    '用于脚本与分镜，按文本用量计费，不单独弹审批。验证密钥后可刷新候选模型，实际可用性以调用为准。',
  seamTrimSeconds:
    '分别裁剪第 2、3…段开头，例如 0.5,0。留空使用模型默认值，填 0 关闭；每项为 0–3 秒。',
  maxWaitMs: '至少 1 秒，支持小数。最长等待时间不得小于查询间隔。',
  sidebarAssistantEnabled: '默认关闭。当前版本仅保存偏好，尚未接入侧栏助手。',
}
const groups: [string, string, (keyof Preferences)[], string?][] = [
  ['advancedPicture', '画面', ['watermark']],
  [
    'advancedMerge',
    '视频合并',
    ['mergeMode', 'seamTrimSeconds'],
    '所有原始分段自动保留，便于预览、续做和重新剪辑。',
  ],
  ['advancedWait', '查询与等待', ['pollIntervalMs', 'maxWaitMs']],
  [
    'advancedTools',
    '本地工具',
    ['ffmpegBinary', 'ffprobeBinary'],
    '通常无需填写；已安装但无法自动识别时，可指定可执行文件路径。',
  ],
  [
    'advancedStats',
    '使用统计',
    ['usageStatsEnabled'],
    '用于改善插件并排查故障。当前版本仅保存偏好，不上报数据。',
  ],
]
export function Settings({
  view,
  client,
}: { view?: string; client?: Client } = {}) {
  const [snapshot, setSnapshot] = useState<SettingsResponse>()
  const [value, setValue] = useState(defaults)
  const [keys, setKeys] = useState<Keys>({})
  const [visible, setVisible] = useState<Secret>()
  const [pending, setPending] = useState<SettingsAction | null>('status')
  const [feedback, setFeedback] = useState<SettingsResponse>()
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const busy = !!pending
  const readonly = snapshot?.writable === false
  const dirty =
    Object.values(keys).some(Boolean) ||
    (Object.keys(defaults) as (keyof Preferences)[]).some(
      (k) => value[k] !== (snapshot?.value ?? defaults)[k],
    )
  function load(result: SettingsResponse) {
    setSnapshot(result)
    setValue(result.value ?? defaults)
    setKeys({})
    setVisible(undefined)
    setFeedback(undefined)
    setError('')
    setNotice(result.message)
  }
  useEffect(() => {
    let active = true
    request('status')
      .then((result) => {
        if (active) load(result)
      })
      .catch(() => {
        if (active) setError('暂时无法加载插件设置，请重启 Harness 后重试。')
      })
      .finally(() => {
        if (active) setPending(null)
      })
    return () => {
      active = false
    }
  }, [])
  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => setNotice(''), 2500)
    return () => window.clearTimeout(timer)
  }, [notice])
  useEffect(() => {
    if (dirty || busy) return
    let active = true
    const refresh = () => {
      void request('status')
        .then((result) => {
          if (
            active &&
            result.value &&
            result.value.imageModel !== value.imageModel
          )
            load(result)
        })
        .catch(() => {})
    }
    window.addEventListener('focus', refresh)
    return () => {
      active = false
      window.removeEventListener('focus', refresh)
    }
  }, [dirty, busy, value.imageModel])
  const shared = value.imageUseVideoKey
  function edit() {
    setError('')
    setNotice('')
    setFeedback(undefined)
  }
  async function run(action: 'test' | 'save' | 'reset') {
    if (busy) return
    if (
      action === 'reset' &&
      !window.confirm(
        '确定重置插件吗？这会清除本插件保存的配置和 API密钥，使用同一凭证的插件也会受到影响。设备ID保持不变。',
      )
    )
      return
    if (action === 'save') {
      const problem = invalidSettings(value)
      if (problem) {
        setError(problem)
        return
      }
    }
    setPending(action)
    edit()
    try {
      const result = await request(
        action,
        action === 'save'
          ? { value, keys: shared ? { apiKey: keys.apiKey } : keys }
          : undefined,
      )
      if (action === 'test') {
        setFeedback(result)
        return
      }
      if (!result.saved) {
        setError(result.message || '无法保存设置')
        return
      }
      load(result)
    } catch {
      setError(
        action === 'test'
          ? '验证未完成，请确认插件服务可用后重试。'
          : action === 'save'
            ? '保存失败，请检查设置后重试。'
            : '重置失败，请重试。',
      )
    } finally {
      setPending(null)
    }
  }
  if (view === 'summary')
    return (
      <span className="mom-hint">
        {snapshot?.configured
          ? 'MetaOntic AI · ' + value.model
          : '请选择接入方式，填写 API密钥后保存。'}
      </span>
    )
  if (!snapshot)
    return (
      <div className="mom-page">
        <style>{settingsCss}</style>
        <p className="mom-notice" role="status">
          {pending ? '读取配置中…' : error}
        </p>
      </div>
    )
  function field(name: keyof Preferences) {
    const current = value[name],
      id = 'mom-' + name
    const toggle = typeof current === 'boolean'
    const wide = [
      'model',
      'imageModel',
      'textModel',
      'mergeMode',
      'imageUseVideoKey',
      'sidebarAssistantEnabled',
    ].includes(name)
    const options: string[] =
      name in choices ? [...choices[name as keyof typeof choices]] : []
    if (name === 'imageModel') options.reverse()
    if (name === 'textModel')
      for (const item of [value.textModel, ...(feedback?.models ?? [])])
        if (!options.includes(item)) options.push(item)
    const attributes = {
      id,
      'data-field': name,
      disabled:
        busy ||
        readonly ||
        (!enabledOperations.videoGeneration &&
          [
            'model',
            'ratio',
            'generateAudio',
            'watermark',
            'seamTrimSeconds',
            'mergeMode',
            'pollIntervalMs',
            'maxWaitMs',
            'ffmpegBinary',
            'ffprobeBinary',
            'sidebarAssistantEnabled',
          ].includes(name)),
    }
    function change(next: string | number | boolean) {
      if (name === 'imageUseVideoKey') {
        setVisible(undefined)
        if (next) setKeys({ apiKey: keys.apiKey })
      }
      edit()
      setValue({
        ...value,
        [name]: next,
        ...(name === 'imageModel' ? { imageModelExplicit: true } : {}),
      })
    }
    return (
      <div
        key={name}
        className={
          'mom-field' +
          (toggle ? ' mom-field-switch' : '') +
          (wide ? ' mom-field-wide' : '')
        }
      >
        {toggle ? (
          <label className="mom-switch" htmlFor={id}>
            <input
              {...attributes}
              type="checkbox"
              role="switch"
              checked={current}
              onChange={(e) => change(e.currentTarget.checked)}
            />
            <span>{labels[name]}</span>
          </label>
        ) : (
          <>
            <label className="mom-label" htmlFor={id}>
              {labels[name]}
            </label>
            {options.length ? (
              <select
                {...attributes}
                className="mom-input"
                title={String(current)}
                value={current}
                onChange={(e) => change(e.currentTarget.value)}
              >
                {options.map((option) => (
                  <option key={option} value={option}>
                    {name === 'imageModel'
                      ? (imageRegistry.find((m) => m.id === option)
                          ?.displayName ?? option)
                      : option === 'copy'
                        ? '无损拼接'
                        : option === 'reencode'
                          ? '重编码拼接'
                          : option}
                  </option>
                ))}
              </select>
            ) : typeof current === 'number' ? (
              <input
                {...attributes}
                className="mom-input"
                type="number"
                min="1"
                step="0.001"
                value={Number.isFinite(current) ? current / 1000 : ''}
                onChange={(e) =>
                  change(Math.round(e.currentTarget.valueAsNumber * 1000))
                }
              />
            ) : (
              <input
                {...attributes}
                type="text"
                className={
                  'mom-input' + (name.endsWith('Binary') ? ' mom-mono' : '')
                }
                value={current}
                onChange={(e) => change(e.currentTarget.value)}
              />
            )}
          </>
        )}
        {hints[name] && (
          <span className="mom-hint" style={{ marginTop: 4 }}>
            {hints[name]}
          </span>
        )}
      </div>
    )
  }
  function secret(name: Secret, label: string) {
    const shown = visible === name
    const verify = shared ? name === 'apiKey' : name === 'textApiKey'
    const eye = shown ? '隐藏密钥' : '显示密钥'
    const id = 'mom-' + name
    const original = name === 'apiKey' ? 'metaonticApiKey' : name
    return (
      <div className="mom-field mom-field-wide">
        <label className="mom-label" htmlFor={id}>
          {label}
        </label>
        <div className="mom-key-control">
          <input
            className="mom-input"
            id={id}
            data-field={original}
            name={name}
            type={shown ? 'text' : 'password'}
            value={keys[name] ?? ''}
            placeholder={
              (snapshot?.secrets?.[name] ??
              (name === 'apiKey' && snapshot?.configured))
                ? '已配置，留空保留现有 API密钥'
                : ''
            }
            autoComplete="new-password"
            spellCheck={false}
            disabled={busy || readonly}
            onChange={(e) => {
              setKeys({ ...keys, [name]: e.currentTarget.value })
              edit()
            }}
          />
          <button
            type="button"
            className="mom-key-eye"
            data-action={'toggle-' + original}
            aria-label={eye}
            title={eye}
            aria-controls={id}
            aria-pressed={shown}
            disabled={busy}
            onClick={() => setVisible(shown ? undefined : name)}
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
              <circle cx="12" cy="12" r="3" />
              {shown && <path d="M3 3l18 18" />}
            </svg>
          </button>
          {verify && (
            <button
              type="button"
              className="mom-btn mom-key-verify"
              data-action="check-connection"
              disabled={busy || dirty}
              onClick={() => void run('test')}
            >
              {pending === 'test' ? '正在验证并读取模型…' : '验证KEY'}
            </button>
          )}
        </div>
        {verify && (
          <div role="status" aria-live="polite">
            {dirty && (
              <p className="mom-hint">有未保存的修改，请先保存后验证。</p>
            )}
            {feedback?.checks?.map((c) => (
              <p
                key={c.label}
                className={'mom-status ' + (c.ok ? 'mom-success' : 'mom-error')}
              >
                {c.label}：{c.message}
              </p>
            ))}
          </div>
        )}
        {name === 'apiKey' && (
          <span className="mom-hint" style={{ marginTop: 4 }}>
            填写后保存；费用与用量在渠道平台查看。
          </span>
        )}
      </div>
    )
  }
  const footer = error || (dirty ? '有未保存的改动' : notice)
  return (
    <form
      className="mom-page"
      onSubmit={(e) => {
        e.preventDefault()
        if (!readonly && dirty) void run('save')
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !busy && dirty)
          load({ ...snapshot, message: '' })
      }}
    >
      <style>{settingsCss}</style>
      {readonly && <p className="mom-notice">当前配置为只读，无法保存修改。</p>}
      <div className="mom-section">
        <div className="mom-section-head">
          <span className="mom-section-title">生成参数</span>
          <span className="mom-apply-key-wrap">
            <a
              href="https://ai.bileego.com/sign-up?aff=SuxW"
              target="_blank"
              rel="noopener noreferrer"
              className="mom-apply-key"
              aria-describedby="mom-signup"
            >
              去申请 API密钥 <span aria-hidden="true">↗</span>
            </a>
            <span
              id="mom-signup"
              role="tooltip"
              className="mom-apply-key-tooltip"
            >
              前往 MetaOntic AI 注册并申请密钥
            </span>
          </span>
        </div>
        <div className="mom-parameter-group">
          <div className="mom-parameter-heading">模型配置</div>
          <div className="mom-model-settings">
            {field('imageUseVideoKey')}
            {shared && secret('apiKey', '共用 API密钥')}
            <div className="mom-model-grid">
              <div className="mom-model-card" data-group="video-model">
                {field('model')}
                {!shared && secret('apiKey', '视频模型 API密钥')}
              </div>
              <div className="mom-model-card" data-group="image-model">
                {field('imageModel')}
                {!shared && secret('imageApiKey', '图片模型 API密钥')}
              </div>
            </div>
            <div className="mom-model-card" data-group="text-model">
              {field('textModel')}
              {!shared && secret('textApiKey', '文本模型 API密钥')}
            </div>
          </div>
        </div>
      </div>
      <details className="mom-section mom-advanced">
        <summary className="mom-advanced-toggle">
          <span>更多设置</span>
          <span className="mom-hint">视频功能尚未开放 · 保留历史偏好</span>
        </summary>
        <div className="mom-advanced-body">
          <div className="mom-advanced-group" data-group="sectionVideo">
            <div className="mom-parameter-heading">画面与声音</div>
            <div className="mom-av-grid">
              <div className="mom-av-card">
                {field('ratio')}
                <span className="mom-hint">选择横屏、竖屏或自动适配画面。</span>
              </div>
              <div className="mom-av-card mom-av-audio">
                <span className="mom-label">声音设置</span>
                {field('generateAudio')}
                <span className="mom-hint">对白、音乐与环境声按脚本安排。</span>
              </div>
            </div>
          </div>
          {groups.map(([group, title, names, hint]) => (
            <div
              key={group}
              className={
                'mom-advanced-group' +
                (group === 'advancedTools' ? ' mom-advanced-tools' : '')
              }
              data-group={group}
            >
              <div className="mom-parameter-heading">{title}</div>
              <div className="mom-grid">{names.map(field)}</div>
              {hint && (
                <p className="mom-hint" style={{ margin: 0 }}>
                  {hint}
                </p>
              )}
            </div>
          ))}
        </div>
      </details>
      <div className="mom-section mom-interface" data-group="interface">
        <div className="mom-section-title">界面显示</div>
        <div className="mom-grid">{field('sidebarAssistantEnabled')}</div>
      </div>
      <VersionCard client={client} />
      {footer && (
        <div className="mom-footer" role="status">
          <span
            className={
              'mom-status ' +
              (error ? 'mom-error' : dirty ? 'mom-hint' : 'mom-success')
            }
          >
            {footer}
          </span>
        </div>
      )}
      {(dirty || snapshot.canReset) && (
        <div className="mom-footer mom-reset-row">
          <span className="mom-hint">
            清除本机保存的 API密钥与自定义设置，保留设备ID。
          </span>
          {dirty && (
            <button
              type="submit"
              data-action="save"
              className="mom-btn mom-btn-primary"
              disabled={busy || readonly}
            >
              {pending === 'save' ? '保存中…' : '保存'}
            </button>
          )}
          <button
            type="button"
            data-action="reset"
            className="mom-btn"
            disabled={busy || readonly}
            onClick={() => void run('reset')}
          >
            {pending === 'reset' ? '重置中…' : '重置插件'}
          </button>
        </div>
      )}
    </form>
  )
}
interface Client {
  get?(name: string): unknown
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
    ctx.slots.register({ name, key: packageName }, (props) => (
      <Settings {...props} client={ctx} />
    )),
  )
}
