import {useState,useEffect} from 'react'
import {settingsPath,type SettingsAction,type SettingsResponse} from '../settings.js'

async function request(action:SettingsAction,apiKey?:string):Promise<SettingsResponse>{
 const url=new URL(settingsPath.slice(1),document.baseURI)
 if(url.origin!==location.origin)throw Error()
 const response=await fetch(url,{method:'POST',mode:'same-origin',redirect:'error',cache:'no-store',headers:{'Content-Type':'application/json','X-MetaOntic-Settings':'1'},body:JSON.stringify({action,apiKey})})
 if(!response.ok)throw Error()
 return response.json()
}

export function Settings(){
 const [draft,setDraft]=useState('')
 const [visible,setVisible]=useState(false)
 const [busy,setBusy]=useState(true)
 const [state,setState]=useState<SettingsResponse>({configured:false,message:''})
 useEffect(()=>{
 let active=true
 request('status').then(result=>{if(active)setState(result)}).catch(()=>{if(active)setState({configured:false,message:'无法读取宿主凭证状态。'})}).finally(()=>{if(active)setBusy(false)})
 return ()=>{active=false}
 },[])
 async function run(action:'test'|'save'){
 setBusy(true)
 try{
 const result=await request(action,draft)
 setState(result)
 if(result.saved){setDraft('');setVisible(false)}
 }catch{setState({...state,message:action==='save'?'保存设置失败，请重试。':'网络连接失败'})}
 finally{setBusy(false)}
 }
 const disabled=busy||(!draft.trim()&&!state.configured)
 return <form style={{maxWidth:520,display:'grid',gap:12}} onSubmit={event=>{event.preventDefault();if(!disabled)void run('save')}}>
 <h2>MetaOntic Media</h2>
 <label htmlFor="apiKey">API Key *</label>
 <div style={{display:'flex',gap:8}}>
 <input id="apiKey" name="apiKey" type={visible?'text':'password'} required={!state.configured} aria-required="true" aria-describedby="apiKeyHelp" autoComplete="new-password" spellCheck={false} disabled={busy} placeholder="请输入 MetaOntic AI API Key" value={draft} onChange={e=>{setDraft(e.currentTarget.value);setState({...state,message:''})}} style={{flex:1,minWidth:0,padding:8}}/>
 <button type="button" disabled={busy||!draft} aria-pressed={visible} onClick={()=>setVisible(!visible)}>{visible?'隐藏密钥':'显示密钥'}</button>
 </div>
 <small id="apiKeyHelp">用于调用 MetaOntic AI 图片及视频生成服务。</small>
 <div style={{display:'flex',gap:10}}>
 <button type="button" disabled={disabled} onClick={()=>void run('test')}>测试连接</button>
 <button type="submit" disabled={disabled}>保存设置</button>
 </div>
 <div role="status">{state.message}</div>
 </form>
}

interface Client{
 slots:{
 inject(key:string,setup:()=>()=>void):void
 register(options:{name:string;key:string},component:typeof Settings):()=>void
 }
}
export const inject=['slots']
export function apply(ctx:Client){
 const name='plugins.bundle.config'
 ctx.slots.inject(name,()=>ctx.slots.register({name,key:'dsh-metaontic-media'},Settings))
}
