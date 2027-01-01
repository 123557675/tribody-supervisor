const fs = require('node:fs')
const path = require('node:path')
const {spawn,spawnSync} = require('node:child_process')
const cwd = path.join(__dirname,'work','run')
fs.mkdirSync(cwd,{recursive:true})
const codex = process.env.TRIBODY_CODEX || process.env.CODEX_APP_RUNTIME_CLI_PATH || 'codex.exe'
const agy = path.join(__dirname,'bin','agy.exe')
const env = {...process.env}
for(const k in env) if (/^(OPENAI_|GEMINI_|GOOGLE_|ANTHROPIC_|CODEX_(API|THREAD|SESSION|PERMISSION|APP_TOOLS|MCP|CI|INTERNAL))/.test(k)) delete env[k]

function launch(file,args,input,signal,timeout=240000){
  signal.throwIfAborted()
  return new Promise((resolve,reject)=>{
    const proc=spawn(file,args,{cwd,env,windowsHide:true,shell:false})
    let out='',err='',failure
    function stop(reason){
      if(failure) return
      failure=reason
      if(proc.pid && proc.exitCode===null){
        spawnSync(path.join(process.env.SystemRoot,'System32','taskkill.exe'),['/pid',String(proc.pid),'/t','/f'],{windowsHide:true,timeout:5000})
        proc.kill()
      }
    }
    const cancel=()=>stop('已停止')
    signal.addEventListener('abort',cancel)
    const timer=setTimeout(()=>stop('执行超时'),timeout)
    proc.stdout.setEncoding('utf8').on('data',s=>{out+=s;if(out.length>4e6)stop('输出超限')})
    proc.stderr.setEncoding('utf8').on('data',s=>{err=(err+s).slice(-4000)})
    proc.stdin.on('error',()=>{})
    proc.on('error',e=>{failure=e.code})
    proc.on('close',code=>{
      clearTimeout(timer)
      signal.removeEventListener('abort',cancel)
      if(failure || code!==0){
        const info=err+out.slice(-1000)
        const transient=/ECONNRESET|ETIMEDOUT|502 Bad Gateway|503 Service Unavailable/i.test(info) && !/quota|limit|login|credit|auth/i.test(info)
        const reason=failure || (/quota|limit reached|credits/i.test(info)?'额度受限':/login|authentication required/i.test(info)?'请检查 CLI 登录':transient?'临时网络错误':'CLI 退出码 '+code)
        reject(Object.assign(new Error(reason),{transient:!failure&&transient}))
      }else resolve({out,err})
    })
    proc.stdin.end(input)
  })
}
const lines=s=>s.trim().split(/\r?\n/).map(JSON.parse.bind(JSON)).filter(Boolean)
function parseCodex(out){
  const events=lines(out)
  const text=events.findLast(e=>e.type==='item.completed'&&e.item.type==='agent_message'&&(!e.item.phase||e.item.phase==='final_answer'))?.item.text
  const end=events.at(-1)
  if(!text?.trim()||end?.type!=='turn.completed')throw Error('Codex 未返回完整结果')
  return {text,usage:end.usage,session:events[0].thread_id}
}
function parseGemini(out){
  const r=lines(out).findLast(e=>e.event==='result')?.result
  if(r?.status!=='SUCCESS'||!r.response?.trim())throw Error('Gemini 未返回完整结果')
  return {text:r.response,usage:r.usage,session:r.conversation_id}
}
async function quota(signal){
  const {out}=await launch(agy,['usage','--json'],'',signal,45000)
  const group=JSON.parse(out).command?.data?.groups?.find(g=>g.name==='Gemini Models')
  if(!group?.buckets?.length||group.buckets.some(b=>!Number.isFinite(b.remaining_fraction)||b.remaining_fraction<0||b.remaining_fraction>1))throw Error('无法确认 Gemini 额度')
  const b=group.buckets.reduce((a,b)=>a.remaining_fraction<b.remaining_fraction?a:b)
  return {remaining:b.remaining_fraction,reset:b.reset_time,at:Date.now(),windows:group.buckets.map(x=>({type:x.window,remaining:x.remaining_fraction*100,reset:Date.parse(x.reset_time)||null}))}
}
const providers={
  codex:{waitForLogin:true,label:'Codex · ChatGPT',file:codex,async run(prompt,signal,model,onCall){
    const login=await launch(codex,['login','status'],'',signal,20000)
    if(!/Logged in using ChatGPT/i.test(login.out+login.err))throw Error('仅支持 ChatGPT 登录')
    signal.throwIfAborted()
    onCall?.()
    const {out}=await launch(codex,['exec',...(model?['--model',model]:[]),'--ignore-user-config','--skip-git-repo-check','--ephemeral','--sandbox','read-only','--json','-'],prompt,signal)
    return parseCodex(out)
  }}
}
for(const model of ['gemini-helium-low','gemini-4-hydrogen-medium']){
  providers[model]={label:model,file:agy,quota,async run(prompt,signal,_model,onCall){
    signal.throwIfAborted()
    onCall?.()
    const {out}=await launch(agy,['--no-server','--mode','plan','--disable-slash-commands','--model',model,'--input-format','stream-json','--output-format','stream-json','--print-timeout','220s'],JSON.stringify({event:'user',message:{content:prompt}})+'\n',signal)
    return parseGemini(out)
  }}
}
module.exports={identify:()=>require('./identity')(codex,{env,cwd}),providers,parseCodex,parseGemini,quota}
