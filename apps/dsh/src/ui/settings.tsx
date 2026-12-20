import { useState, useEffect } from 'react'
import {
  settingsPath,
  type SettingsAction,
  type SettingsResponse,
} from '../settings.js'

export async function request(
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

import {settingsCss} from './theme.js'
import {METAONTIC_BASE_URL} from '@metaontic/media-shared'
declare const __MEDIA_VERSION__:string

// 仅在当前 DSH 界面本地保存随机标识，不读取机器信息或上传。
function deviceLabel(){
 try{
 const key='dsh-metaontic-media.device'
 const existing=window.localStorage.getItem(key)
 if(existing&&/^dsh-[a-f0-9]{12}$/.test(existing))return existing
 const id='dsh-'+window.crypto.randomUUID().replaceAll('-','').slice(0,12)
 window.localStorage.setItem(key,id)
 return id
 }catch{return ''}
}
function VersionCard(){
 const [device]=useState(deviceLabel)
 const [copy,setCopy]=useState('复制')
 const [checking,setChecking]=useState(false)
 const [message,setMessage]=useState('')
 async function check(){
 setChecking(true)
 try{
 const {latest}=await request('update')
 if(!latest)throw Error()
 const newer=latest.localeCompare(__MEDIA_VERSION__,'en',{numeric:true})>0
 setMessage((newer?'发现新版本 v'+latest+'，请在 DSH 插件管理中更新。':'当前已是最新版本。')+' 检查时间 '+new Date().toLocaleTimeString())
 }catch{setMessage('检查更新失败，请稍后重试。')}
 finally{setChecking(false)}
 }
 return <div className="mom-card mom-version-card" data-field="version">
 <div className="mom-card-head">
 <span className="mom-card-title">插件版本</span>
 <div className="mom-version-identity">
 <span data-field="versionCurrent" className="mom-hint mom-current-version">当前版本 v{__MEDIA_VERSION__}</span>
 <div className="mom-hint mom-device-label" data-field="deviceLabel" title="仅用于当前浏览器中的插件设置，不上传">
 <span>设备ID</span><code>{device||'暂不可用'}</code>
 {device&&<button type="button" data-action="copy-device-label" aria-live="polite" onClick={async()=>{try{await window.navigator.clipboard.writeText(device);setCopy('已复制')}catch{setCopy('请手动复制')}}}>{copy}</button>}
 </div></div>
 <button type="button" data-action="update-check" className="mom-btn mom-btn-sm mom-trailing" disabled={checking} onClick={()=>void check()}>{checking?'检查中…':'检查更新'}</button>
 </div>
 {message&&<span className="mom-hint" role="status">{message}</span>}
 </div>
}

export function Settings(){
 const [draft,setDraft]=useState('')
 const [visible,setVisible]=useState(false)
 const [pending,setPending]=useState<SettingsAction|null>('status')
 const [state,setState]=useState<SettingsResponse>()
 const [feedback,setFeedback]=useState('')
 const [error,setError]=useState('')
 const busy=!!pending
 const dirty=!!draft
 const readonly=state?.writable===false
 const clear=()=>{setDraft('');setVisible(false);setFeedback('');setError('')}
 useEffect(()=>{
 let active=true
 request('status').then(result=>{if(active)setState(result)}).catch(()=>{if(active)setError('无法读取宿主凭证状态。')}).finally(()=>{if(active)setPending(null)})
 return ()=>{active=false}
 },[])
 async function run(action:'test'|'save'|'reset'){
 if(busy)return
 if(action==='reset'&&!window.confirm('清除 DSH 本地保存的 MetaOntic API密钥和未保存的修改？其他使用同一凭证的插件也会受到影响。'))return
 setPending(action);setFeedback('');setError('')
 try{
 const result=await request(action,action==='save'?draft:undefined)
 if(action==='test'){setFeedback(result.message);return}
 if(action==='save'&&!result.saved){setError(result.message);return}
 clear();setState(result)
 }catch{
 if(action==='test')setFeedback('网络连接失败')
 else setError(action==='save'?'保存设置失败，请重试。':'重置失败，请重试。')
 }finally{setPending(null)}
 }
 if(!state)return <div className="mom-page"><style>{settingsCss}</style><p className="mom-notice" role="status">{pending?'加载中…':error}</p></div>
 const eye=visible?'隐藏密钥':'显示密钥'
 const footer=error||(dirty?'有未保存的改动':state.message)
 return <form className="mom-page" onSubmit={e=>{e.preventDefault();if(!readonly&&draft.trim())void run('save')}}>
 <style>{settingsCss}</style>
 {readonly&&<p className="mom-notice">当前配置只读。</p>}
 <div className="mom-section">
 <div className="mom-section-head"><span className="mom-section-title">生成参数</span>
 <span className="mom-apply-key-wrap"><a href="https://ai.bileego.com/sign-up?aff=VzYr" target="_blank" rel="noopener noreferrer" className="mom-apply-key" aria-describedby="mom-signup">去申请 API密钥 <span aria-hidden="true">↗</span></a>
 <span id="mom-signup" role="tooltip" className="mom-apply-key-tooltip">前往 MetaOntic AI 注册并申请密钥</span></span></div>
 <div className="mom-parameter-group">
 <div className="mom-parameter-heading">模型配置</div>
 <div className="mom-model-settings">
 <div className="mom-field">
 <label className="mom-label" htmlFor="mom-apiKey">共用 API密钥</label>
 <div className="mom-key-control">
 <input className="mom-input" id="mom-apiKey" name="apiKey" type={visible?'text':'password'} value={draft} placeholder={state.configured?'已配置，留空保留现有 API密钥':''} autoComplete="new-password" spellCheck={false} disabled={busy||readonly} aria-describedby="mom-key-help" onChange={e=>{setDraft(e.currentTarget.value);setFeedback('');setError('');setState({...state,message:''})}}/>
 <button type="button" className="mom-key-eye" data-action="toggle-apiKey" aria-label={eye} title={eye} aria-controls="mom-apiKey" aria-pressed={visible} disabled={busy} onClick={()=>setVisible(!visible)}>
 <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>{visible&&<path d="M3 3l18 18"/>}</svg></button>
 <button type="button" className="mom-btn mom-key-verify" data-action="check-connection" disabled={busy||dirty||!state.configured} onClick={()=>void run('test')}>{pending==='test'?'验证中…':'验证KEY'}</button>
 </div>
 <div role="status" aria-live="polite">{dirty&&<p className="mom-hint">有未保存的修改，请先保存后验证。</p>}{feedback&&<p className={'mom-status '+(feedback.includes('连接成功')?'mom-success':'mom-error')}>{feedback}</p>}</div>
 <span id="mom-key-help" className="mom-hint" style={{marginTop:4}}>填写后保存；费用与用量在渠道平台查看。</span>
 </div></div></div></div>
 <details className="mom-section mom-advanced"><summary className="mom-advanced-toggle">更多设置<span className="mom-hint">接入地址 · 凭证状态</span></summary>
 <div className="mom-advanced-body mom-hint"><div>服务地址　{METAONTIC_BASE_URL}</div><div>API密钥　{state.configured?'已配置':'未配置'}</div></div></details>
 <VersionCard/>
 {footer&&<div className="mom-footer" role="status"><span className={'mom-status '+(error?'mom-error':dirty?'mom-hint':'mom-success')}>{footer}</span></div>}
 {(dirty||state.canReset)&&<div className="mom-footer mom-reset-row">
 <span className="mom-hint">{state.canReset?'清除本机保存的 API密钥，保留设备ID。':'撤销尚未保存的修改。'}</span>
 {dirty&&<button type="submit" data-action="save" className="mom-btn mom-btn-primary" disabled={busy||readonly||!draft.trim()}>{pending==='save'?'保存中…':'保存'}</button>}
 {dirty&&<button type="button" data-action="discard" className="mom-btn" disabled={busy} onClick={clear}>撤销更改</button>}
 {state.canReset&&<button type="button" data-action="reset" className="mom-btn" disabled={busy||readonly} onClick={()=>void run('reset')}>{pending==='reset'?'重置中…':'重置插件'}</button>}
 </div>}
 </form>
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
