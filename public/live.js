window.startLive=async function({state,$,escapeHtml:h,toast,setGauge,applyLang,I18N,renderDispatchLog,loadEnv,loadRules,updateSyncStamp,resizeCanvas,cam}){
  const one=s=>document.querySelector(s)
  Object.assign(state,{tasks:[],dispatchLogs:[],mode:'real',persistentMode:false})
  Object.assign(I18N.zh,{remaining:'CLI 余量',roleHub:'文献阅读 · 写作',roleExec:'规划 · 审核',roleGate:'预留',orbitSub:'Codex 规划 → Gemini 写作 → Codex 审核 → 人工决定',runDemo:'查看演示'})
  Object.assign(I18N.en,{remaining:'Weekly',roleHub:'Read & write',roleExec:'Plan & review',roleGate:'Offline',orbitSub:'Plan → Write → Review → Human decision',runDemo:'Demo'})
  applyLang()
  one('.subtitle').textContent='THREE-BODY WORKFLOW · CLI + WEB'
  $('modeText').textContent='真实协作'
  $('modeToggleBtn').onclick=$('orbitDemoBtn').onclick=()=>location.search='?demo'
  $('langToggleBtn').onclick=()=>{state.lang=state.lang==='zh'?'en':'zh';applyLang()}
  $('lanBadge').title='手机连接与设备管理'
  $('lanBadge').onclick=()=>window.phonePanel({api,toast,state})
  $('orbitResetBtn').onclick=()=>Object.assign(cam,{rotY:-.25,rotX:.32,zoom:1})
  $('orbitPauseBtn').onclick=()=>{state.motionPaused=!state.motionPaused;applyLang()}
  window.addEventListener('resize',resizeCanvas)
  document.querySelectorAll('.d-tab').forEach(el=>el.onclick=()=>{
    document.querySelectorAll('.d-tab,.d-panel').forEach(x=>x.classList.remove('active'))
    el.classList.add('active')
    $('dtab-'+el.dataset.dtab).classList.add('active')
  })
  one('.rules-tip').textContent='新任务会保存当前规则副本，并随材料发送给所选模型。'
  one('[data-dtab="rules"]').textContent='派活规则'
  one('.model-meta').textContent='Antigravity CLI · 网页备用'
  one('.codex-tier-row').innerHTML='<span class="tier-hint">ChatGPT 登录 · CLI 默认模型</span>'
  $('persistToggle').remove()
  const meters=window.quotaMeters({$,one,state,setGauge})
  $('claudeStateCap').textContent='未接入'
  $('claudeTokenMeter').remove()
  one('.gates-strip').innerHTML='<span class="mini-note">未启用调用</span>'
  one('.orbit-legend').innerHTML='<span><i class="lg-dot gemini"></i> Gemini · 阅读写作</span><span><i class="lg-dot codex"></i> Codex · 规划审核</span><span><i class="lg-dot claude"></i> Claude · 预留</span>'
  for(const k of ['Gemini','Codex','Claude']){$('pct'+k).textContent='—';setGauge('ring'+k,0)}
  $('codexStat').textContent=$('geminiStat').textContent='同步中'
  const labels={queued:'排队',running:'运行中',review:'待拍板',stuck:'暂停',stopped:'已停止',rejected:'已驳回',done:'已通过'}
  const stages=['规划','阅读写作','审核','人工决定']
  const date=v=>new Date(v).toLocaleString('zh-CN')
  const usage=u=>u?'输入 '+(u.input_tokens??'—')+' · 输出 '+(u.output_tokens??'—')+' tokens':'用量未知'
  async function api(url,data){
    const r=await fetch('/api/'+url,data?{method:'POST',headers:{'Content-Type':'application/json','X-Tribody':'1'},body:JSON.stringify(data)}:{})
    if(r.status===401&&location.protocol==='https:'){location.replace('/');throw Error('请重新配对')}
    const b=await r.json()
    if(!r.ok)throw Error(b.error||'请求失败 '+r.status)
    return b
  }
  $('newTaskBtn').disabled=true
  const assignments=window.assignmentPanel({state,$,one,api,toast,sync,applyLang,I18N})
  const split=p=>p?(p.mode==='manual'?'手动':'自动')+' · '+(p.channel==='web'?'网页':p.channel==='solo'?'Codex CLI':'Gemini CLI')+' · '+(p.tier==='unknown'?'套餐未知':p.tier.toUpperCase())+' · Codex '+p.codex+'% / Gemini '+p.gemini+'%':''
  $('taskQueue').insertAdjacentHTML('beforebegin','<div id="scopeBar"><select id="scope" aria-label="按项目筛选任务"></select><span class="mini-note">筛选任务与日志</span></div>')
  $('scope').onchange=render
  const direct=t=>t.route?.path==='direct'
  const phases=t=>direct(t)?['单模型直达','人工决定']:stages
  const projectName=t=>t.research?.project||'独立任务'
  function render(){
    state.tasks.forEach(t=>t.short=t.id.slice(0,8))
    const scope=$('scope')
    const selected=scope.value
    const projects=Array.from(new Set(state.tasks.map(projectName)))
    scope.replaceChildren(new Option('全部项目',''),...projects.map(x=>new Option(x,x)))
    if(projects.includes(selected))scope.value=selected
    const all=state.tasks.filter(t=>!scope.value||projectName(t)===scope.value)
    for(const [k,v] of Object.entries({All:'all',Run:'running',Review:'review',Stuck:'stuck',Done:'done'}))
      $('cnt'+k).textContent=all.filter(t=>v==='all'||t.status===v).length
    $('taskQueue').innerHTML=all.filter(t=>state.filter==='all'||t.status===state.filter).map(t=>{
      const btn=(a,str)=>`<button class="act-btn" data-id="${t.id}" data-action="${a}">${str}</button>`
      return `<div class="q-card ${t.status}"><div class="q-top"><span class="q-title">${h((t.research?.template?t.research.template+" · ":"")+t.title.slice(0,58)+(t.title.length>58?"…":""))}</span><span class="q-badge ${t.status}">${labels[t.status]}</span></div>
      <div class="q-meta"><span class="tag">${t.id.slice(0,8)}</span><span class="tag">${t.step}/${t.models.length} · ${phases(t)[t.step]}</span><span class="tag">${h(t.step===t.models.length?'人工':t.attempts.at(-1)?.step===t.step?t.attempts.at(-1).model:t.models[t.step])}</span></div>
      ${t.research?'<div class="mini-note">'+h([t.research.project,'第 '+t.round+' / '+t.maxRounds+' 轮'].filter(Boolean).join(' · '))+'</div>':''}
      ${direct(t)?'<div class="mini-note">单模型直达 · '+h(t.models[0])+'</div>':t.policy?'<div class="mini-note">'+h(split(t.policy))+'</div>':''}<progress max="${t.models.length}" value="${t.step}"></progress><div class="mini-note">${h(t.note)}</div>
      <div class="q-actions">${btn('detail',t.status==='review'?'查看并审核':'查看详情')}
      ${['queued','running','stuck'].includes(t.status)?btn('stop','停止'):''}
      ${['stopped','stuck'].includes(t.status)?btn('retry',t.pendingCall||t.pendingWeb?'核对后重发':'继续本阶段'):''}</div></div>`
    }).join('')||'<p class="mini-note">当前筛选下暂无任务</p>'
    state.dispatchLogs=all.flatMap(t=>t.events.map(e=>({route:(t.models[e.note.endsWith('完成')?Math.max(0,e.step-1):e.step]||'人工')+' · '+phases(t)[e.note.endsWith('完成')?Math.max(0,e.step-1):e.step],kind:(direct(t)?t.models[0]!=='codex':e.step===1)?'to-gemini':'to-codex',reqId:t.id.slice(0,8),msg:e.note,status:labels[e.status],ts:date(e.at),at:e.at}))).sort((a,b)=>b.at-a.at).slice(0,100)
    renderDispatchLog()
  }
  let last='',seq=0
  async function sync(){
    const id=++seq
    try{
      const d=await api('state')
      if(id!==seq)return
      assignments.update(d)
      const key=JSON.stringify(d.tasks)
      if(key!==last){state.tasks=d.tasks;render();last=key}
      meters.update(d)
      if(d.activity&&d.tasks.some(t=>t.id===d.activity.id&&direct(t)))$('workBadge').textContent=(d.activity.model==='codex'?'Codex':'Gemini')+' · 直达处理中'
      updateSyncStamp()
    }catch(e){meters.offline();$('syncStamp').textContent='同步失败 · '+e.message}
  }
  document.querySelectorAll('.f-btn').forEach(el=>el.onclick=()=>{
    one('.f-btn.active').classList.remove('active');el.classList.add('active');state.filter=el.dataset.filter;render()
  })
  const modal=$('modalBackdrop'),detail=$('steerBackdrop')
  const desk=window.researchDesk({$,one,h,api,toast,modal,detail,state})
  $('newTaskBtn').onclick=()=>{
    const p=assignments.get()
    const manual=p.mode==='manual'
    $('writer').value=p.writer
    $('writer').querySelector('option[value="codex"]').disabled=manual
    $('writerCaption').textContent=manual?'Gemini 接入模型 · 沿用已保存的分工':'阅读与写作 · 规划和审核由 Codex 执行'
    $('writer').disabled=manual&&p.codex===100
    $('cliTier').value=p.cliTier
    $('webFallback').checked=p.webFallback
    distribution()
    modal.classList.remove('hidden')
    one('#modalBackdrop .modal-body').scrollTop=0
  }
  $('closeModalBtn').onclick=$('cancelModalBtn').onclick=()=>modal.classList.add('hidden')
  $('submitTaskBtn').textContent='加入真实队列'
  let sending=false,pending=null
  function actionData(t,action,values={}){
    const expectedVersion=t.events.length
    return {id:t.id,action,expectedVersion,requestId:t.id+':'+expectedVersion+':'+action,...values}
  }
  async function submissionId(payload){
    const data=new TextEncoder().encode(JSON.stringify(payload))
    const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data))).join('.')
    try{pending??=JSON.parse(sessionStorage.getItem('tribody.pending')||'null')}catch{}
    if(pending?.hash!==hash)pending={hash,id:crypto.randomUUID()}
    try{sessionStorage.setItem('tribody.pending',JSON.stringify(pending))}catch{}
    return pending.id
  }
  $('submitTaskBtn').onclick=async function(){
    if(sending)return
    sending=true
    this.disabled=true
    try{
      const research=desk.options()
      if(!research)return
      const payload={...research,title:$('goal').value,source:$('source').value,writer:$('writer').value,cliTier:$('cliTier').value,webFallback:$('webFallback').checked,retry:$('retry').checked}
      const saved=await api('exec',{...payload,requestId:await submissionId(payload)})
      pending=null
      try{sessionStorage.removeItem('tribody.pending')}catch{}
      if(saved.reused)toast('已拦截重复派单，沿用任务 '+saved.id.slice(0,8))
      $('scope').value=''
      desk.reset()
      $('cancelModalBtn').click();one('[data-filter="all"]').click();await sync()
    }catch(e){toast(e.message)}finally{sending=false;desk.length()}
  }
  $('saveRulesBtn').onclick=async()=>{
    try{await api('rules',{content:$('rulesEditor').value});toast('已保存，后续任务生效')}catch(e){toast(e.message)}
  }
  $('taskQueue').onclick=async e=>{
    const b=e.target.closest('button[data-action]')
    if(!b)return
    const {id,action}=b.dataset
    try{
      if(action!=='detail'){
        const t=state.tasks.find(t=>t.id===id)
        const confirmResend=action==='retry'&&Boolean(t.pendingWeb||t.pendingCall)
        if(confirmResend&&!confirm('此阶段可能已被模型接收。请先核对 CLI 或网页记录，重发可能重复消耗额度。确认重新发送？'))return
        b.disabled=true
        try{await api('action',actionData(t,action,{confirmResend}))}finally{b.disabled=false;await sync()}
        return
      }
      const t=await api('task/'+id)
      const manual=!direct(t)&&t.preferences?.mode==='manual'
      const spec=manual?stages.map((stage,i)=>stage+' · '+t.preferences.owners[i]+' '+t.preferences.notes[i]).join('\n'):''
      const roleInfo=direct(t)?'单模型直达 · '+t.models[0]+' · '+t.route.reason+'，不执行模型复审':t.policy?[split(t.policy)+' · '+t.policy.model,spec||('写作 '+t.policy.writer+'\n审核 '+t.policy.review)].join('\n'):spec
      const sheet=t.handoff
      const handoff=sheet?'<details class="r-history"><summary>任务交接单 · '+sheet.evidence.length+' 条原文索引</summary><pre>'+h([
        '任务目标　'+sheet.goal,'禁止事项　'+sheet.forbidden.join(' '),'验收标准　'+sheet.acceptance.join(' '),
        '已完成事项　'+(sheet.completed.join(' → ')||'待执行'),'待解决问题　'+(sheet.issues.join('\n')||'暂无记录'),
        '精简回执',...sheet.receipts.map(r=>r.label+' · '+r.model+' · '+r.scope+'\n'+r.summary+'\n引用 '+(r.cited.join('、')||'未标注')+' · SHA-256 '+r.hash),
        '原文证据索引 · 提交文本 SHA-256 '+sheet.sourceHash,
        ...sheet.evidence.map(e=>'['+e.id+'] '+e.file+' · '+e.locator+' · 字符偏移 ['+e.start+','+e.end+')\n'+t.source.slice(e.start,e.end))
      ].join('\n\n'))+'</pre></details>':''
      const blocks=[['任务',t.title],...(t.pendingCall?[['待确认的发送',t.pendingCall.model+' · '+t.pendingCall.stage+' · '+date(t.pendingCall.started)]]:[]),...(roleInfo?[['任务分工',roleInfo]]:[]),...(t.codexInfo?.model&&(!direct(t)||t.models[0]==='codex')?[['Codex CLI',t.codexInfo.model+' · ChatGPT '+(t.codexInfo.tier||'套餐未知')]]:[]),...t.outputs.map((o,i)=>[phases(t)[i]+' · '+t.models[i],o.text+'\n\n'+usage(o.usage)+'\n'+(o.session||'')]).reverse(),['材料',t.source],['规则',t.rules],['调用记录',t.attempts.map(a=>'第 '+(a.round||1)+' 轮 · '+date(a.start||a.end)+' '+a.model+' '+(a.error||(!a.end?'执行中':'完成'))+' '+usage(a.usage)).join('\n')]]
      const roundInfo=direct(t)?' · 单模型直达':t.round?' · 第 '+t.round+' / '+t.maxRounds+' 轮':''
      const canRevise=t.status==='review'&&t.round<t.maxRounds
      const history=(t.history||[]).map(x=>'<details class="r-history"><summary>第 '+x.round+' 轮 · 查看历史稿和审核</summary><pre>'+h([x.models[1],x.draft.text,x.models[2],x.audit.text,x.feedback].filter(Boolean).join('\n\n'))+'</pre></details>').join('')
      const downloads=t.step===t.models.length?'<button class="btn-ghost" data-act="docx">导出 Word</button><button class="btn-ghost" data-act="xlsx">导出 Excel</button>':''
      const revision=canRevise?'<label class="field">修改意见<textarea id="reviseNote" maxlength="2000" rows="2" placeholder="写明要返修的问题，再点退回修改"></textarea></label>':''
      const saved=t.exports?'<div class="exportHint">data/exports · '+h(Object.values(t.exports).join(' · '))+'</div>':''
      detail.innerHTML=`<div class="modal"><div class="modal-head"><h3>${id.slice(0,8)} · ${labels[t.status]}${roundInfo}</h3><button class="btn-icon" data-act="close">✕</button></div><div class="modal-body"><div class="mini-note">${h([t.research?.project,t.research?.template,t.note].filter(Boolean).join(" · "))}</div>${saved}${handoff}${history}${blocks.map(([k,v])=>'<strong>'+h(k)+'</strong><pre>'+h(v)+'</pre>').join('')}${revision}</div>
      <div class="modal-foot">${downloads}${canRevise?'<button class="btn-ghost" data-act="revise">退回修改</button>':''}${t.status==='review'?'<button class="btn-ghost" data-act="reject">驳回</button><button class="btn-primary" data-act="approve">人工通过</button>':''}<button class="btn-ghost" data-act="close">关闭</button></div></div>`
      detail.classList.remove('hidden')
      one('#steerBackdrop .modal-body').scrollTop=0
      detail.onclick=async ev=>{
        const act=ev.target.dataset.act
        if(!act)return
        ev.target.disabled=true
        try{
          if(['docx','xlsx'].includes(act)){
            const r=await fetch('/api/export',{method:'POST',headers:{'Content-Type':'application/json','X-Tribody':'1'},body:JSON.stringify({id,format:act})})
            if(!r.ok)throw Error((await r.json()).error||'导出失败')
            const a=document.createElement('a')
            a.href=URL.createObjectURL(await r.blob())
            a.download='科研任务-'+id.slice(0,8)+'-第'+(t.round||1)+'轮-'+labels[t.status]+'.'+act
            a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)
            return
          }
          if(act!=='close'){
            if(act==='revise'&&!$('reviseNote').value.trim()){ $('reviseNote').focus();return toast('请填写修改意见') }
            const result=await api('action',actionData(t,act,{feedback:act==='revise'?$('reviseNote').value:undefined}))
            if(result.exports)toast(Object.values(result.exports).some(x=>x.includes('失败'))?'审批已保存，部分导出失败，请在详情重试':'文件已生成至项目 data/exports')
          }
          detail.classList.add('hidden');await sync()
        }catch(e){toast(e.message)}finally{ev.target.disabled=false}
      }
    }catch(e){toast(e.message)}
  }
  let pollTimer=null,disposed=false
  function scheduleSync(){
    if(pollTimer){clearTimeout(pollTimer);pollTimer=null}
    if(disposed||document.hidden)return
    const busy=state.tasks.some(t=>t.status==='running'||t.status==='queued')
    const remote=Boolean(state.env?.channel||location.protocol==='https:')
    const delay=busy?3000:(remote?12000:5000)
    pollTimer=setTimeout(async()=>{await sync();scheduleSync()},delay)
  }
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden){if(pollTimer){clearTimeout(pollTimer);pollTimer=null}}
    else{sync().finally(scheduleSync)}
  })
  $('refreshBtn').onclick=async()=>{try{await api('quota',{});await loadEnv();await sync();scheduleSync()}catch(e){toast(e.message)}}
  loadRules();sync().finally(scheduleSync)
  await loadEnv()
  for(const id of state.env?.writers||[]){
    for(const key of ['writer','directModel'])$(key).add(new Option(state.env.tools[id].label,id))
  }
  if(state.env?.channel){
    document.body.classList.add('paired')
    $('saveRulesBtn').disabled=true
    $('rulesEditor').readOnly=true
    $('rulesSavedHint').textContent='管理目录和修改规则请用电脑端'
    $('modeToggleBtn').hidden=true
    $('orbitDemoBtn').hidden=true
    one('.orbit-hint').textContent='单指旋转 · 双指缩放 · 双击复位'
  }
  assignments.ready()
  await sync()
  $('writer').value='gemini-helium-low'
  if(!state.env?.tiers)return
  const {tiers,weights}=state.env
  tiers.forEach(t=>$('cliTier').add(new Option(t==='unknown'?'未知':t.toUpperCase(),t)))
  desk.onRoute(route=>{
    const p=assignments.get()
    if(!p)return
    const isDirect=route.path==='direct'
    const chosen=$('directModel').value
    const pinned=chosen!=='auto'
    const owner=pinned?chosen:p.mode==='manual'&&p.owners[1]==='codex'?'codex':$('writer').value
    $('routeHint').textContent=(isDirect?'单模型直达':'完整协作')+' · '+route.reason
    $('directField').style.display=isDirect?'':'none'
    $('writer').parentElement.style.display=isDirect?'none':''
    $('rounds').parentElement.style.display=isDirect?'none':''
    if(isDirect){
      $('cliField').style.display=owner==='codex'?'none':''
      $('webField').style.display=pinned||owner==='codex'?'none':''
      $('distribution').textContent=(state.env.tools[owner]?.label||owner)+' · 一次处理后由人验收，不执行模型复审。'+(pinned?'已锁定模型，不自动切换。':'')
      return
    }
    const manual=p?.mode==='manual'
    const solo=$('writer').value==='codex'||manual&&p.codex===100
    for(const id of ['webField','cliField'])$(id).style.display=solo?'none':''
    if(manual){
      $('distribution').textContent='手动 · Codex '+p.codex+'% / Gemini '+(100-p.codex)+'% · '+stages.slice(0,3).map((s,i)=>s+' '+p.owners[i]).join(' → ')
      return
    }
    const c=weights.cli[tiers.indexOf($('cliTier').value)]
    $('distribution').textContent=solo?'全部阶段由 Codex 完成':'职责权重（Codex / Gemini） CLI '+c+' / '+(100-c)+($('webFallback').checked?'。网页自动识别套餐，Plus 70 / 30，Pro 或 Ultra 60 / 40，未识别 75 / 25。':'。CLI 额度为零时暂停。')
  })
  function distribution(){desk.length()}
  for(const id of ['writer','cliTier','webFallback'])$(id).onchange=distribution
  distribution()
}
