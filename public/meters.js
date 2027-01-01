// Quota values are remaining percentages. Do not estimate from local calls.
window.quotaMeters=function({$,one,state,setGauge}){
  const phases=['规划','阅读写作','审核']
  const pad=n=>String(n).padStart(2,'0')
  const clock=d=>pad(d.getHours())+':'+pad(d.getMinutes())
  function time(ms){
    if(!Number.isFinite(ms)||!Number.isFinite(new Date(ms).getTime()))return '未知'
    const d=new Date(ms)
    return pad(d.getMonth()+1)+'/'+pad(d.getDate())+' '+clock(d)
  }
  const valid=w=>w&&Number.isFinite(w.remaining)&&w.remaining>=0&&w.remaining<=100&&(!w.reset||w.reset>Date.now())
  const percent=w=>valid(w)?Number(w.remaining.toFixed(2))+'%':'未知'
  function ring(id,w,caption){
    $('pct'+id).textContent=percent(w)
    const cap=one('#card'+id+' .gauge-cap')
    cap.removeAttribute('data-i18n')
    cap.textContent=caption
    setGauge('ring'+id,valid(w)?w.remaining:0)
  }
  function row(name,w,snapshot){
    const reset=w?.reset>Date.now()?time(w.reset):'未知'
    const stamp=snapshot?.at?'最近读取 '+new Date(snapshot.at).toLocaleString('zh-CN'):'无可用读数'
    return '<div class="quotaRow" title="'+stamp+'"><span>'+name+'</span><b>'+percent(w)+'</b><span>重置 '+reset+'</span></div>'
  }
  const minutes=m=>m===10080?'每周':m===1440?'每日':m>0&&m%60===0?m/60+' 小时':m>0?m+' 分钟':'账户'
  for(const id of ['Gemini','Codex']){
    one('#card'+id+' .model-stats').insertAdjacentHTML('beforebegin','<div class="quotaList" id="limits'+id+'"></div>')
  }
  one('.orbit-title').insertAdjacentHTML('afterend','<span class="workBadge" id="workBadge">状态同步中</span>')
  $('refreshBtn').title='刷新 CLI 和网页额度（会短暂打开 Edge）'
  function activity(a,connected=true){
    state.activeModel=connected?a?.model:null
    state.activeUntil=Date.now()+5500
    const badge=$('workBadge')
    badge.classList.toggle('working',Boolean(a&&connected))
    badge.textContent=!connected?'连接中断 · 状态未知':a?(a.model==='codex'?'Codex':'Gemini')+' · '+phases[a.step]+'中':'当前无模型调用'
  }
  function update(d){
    activity(d.activity)
    const c=d.codexUsage,g=d.quotaError?null:d.quota,w=d.webUsage
    const codex=c?.windows?.length?c.windows:[{minutes:300},{minutes:10080}]
    const cli=g?.windows?.length?g.windows:[{type:'weekly'}]
    const current=w?.windows.find(x=>x.type==='current')
    const weekly=w?.windows.find(x=>x.type==='weekly')
    const main=codex[0]
    ring('Codex',main,minutes(main.minutes)+'余量')
    const web=state.geminiChannel==='web'
    ring('Gemini',web?current:cli[0],web?'网页余量':'CLI 余量')
    $('limitsCodex').innerHTML=codex.map(x=>row('CLI '+minutes(x.minutes),x,c)).join('')+row('网页独立',null,null)
    $('limitsCodex').lastChild.title='当前接入只返回账户限额，没有单独的 Codex 网页额度读数'
    $('limitsGemini').innerHTML=cli.map(x=>row('CLI '+({weekly:'每周',daily:'每日',hourly:'每小时'}[x.type]||'账户'),x,g)).join('')+row('网页当前',current,w)+row('网页每周',weekly,w)
    const stamp=(s,busy)=>busy?'读取中':s?.at?clock(new Date(s.at)):'未知'
    $('geminiStat').textContent='更新 CLI '+stamp(g,d.checking)+' · 网页 '+stamp(w,d.checkingWeb)
    $('codexStat').textContent='账户额度 · 更新 '+stamp(c,d.checking)
  }
  return {update,offline(){update({});activity(null,false)}}
}
