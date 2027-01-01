const {tiers,policy}=require('./routing')
const defaults={mode:'auto',codex:70,owners:['codex','gemini','codex'],notes:['','',''],
  writer:'gemini-helium-low',cliTier:'unknown',webFallback:true}
function validate(s,providers){
  const fail=msg=>{throw Error(msg)}
  if(!s||!['auto','manual'].includes(s.mode))fail('请选择自动或手动')
  if(!Number.isInteger(s.codex)||s.codex<0||s.codex>100)fail('权重须为 0 至 100 的整数')
  if(!Array.isArray(s.owners)||s.owners.length!==3||s.owners.some(x=>!['codex','gemini'].includes(x)))fail('阶段负责人无效')
  if(!Array.isArray(s.notes)||s.notes.length!==3||s.notes.some(x=>typeof x!=='string'||x.length>500))fail('每项职能说明最多 500 字符')
  if(s.mode==='manual'&&((s.codex>0)!==s.owners.includes('codex')||(s.codex<100)!==s.owners.includes('gemini')))fail('请为有权重的模型分配阶段，独立执行时权重应为 100%')
  if(typeof s.writer!=='string'||!Object.hasOwn(providers,s.writer)||!providers[s.writer].quota||!tiers.includes(s.cliTier)||typeof s.webFallback!=='boolean')fail('Gemini 默认配置无效')
  return {mode:s.mode,codex:s.codex,owners:[...s.owners],notes:s.notes.map(x=>x.trim()),writer:s.writer,cliTier:s.cliTier,webFallback:s.webFallback}
}
function allocation(prefs,channel,tier,model){
  const p=policy(channel,tier,model)
  if(prefs?.mode!=='manual')return {...p,mode:'auto'}
  const codex=prefs.codex
  return {...p,mode:'manual',codex,gemini:100-codex,
    writer:prefs.notes[1]||'根据规划整理证据并形成稿件',
    review:prefs.notes[2]||'逐项核对材料，提出审核意见和定稿建议'}
}
function manualPrompt(p,step){
  const c=p.codex,g=100-c
  const names={codex:'Codex',gemini:'Gemini'}
  const lead=c===50?'双方平权，存在分歧时列明依据并交人工决定。':
    names[c>50?'codex':'gemini']+' 主导取舍，另一方提供补充与复核。事实以材料为准，出现冲突必须标明。'
  return ['本任务使用手动分工，覆盖规则中的默认角色。职责权重 Codex '+c+'%，Gemini '+g+'%。'+lead,
    ['规划','阅读与写作','审核'].map((r,i)=>r+'由 '+names[p.owners[i]]+' 负责').join('，'),
    '本阶段由 '+names[p.owners[step]]+' 执行。'+p.notes[step]].join('\n')
}
module.exports={defaults,validate,allocation,manualPrompt}
