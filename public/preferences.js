window.assignmentPanel=function({state,$,one,api,toast,sync,applyLang,I18N}){
  let prefs,context
  const stages=['规划','阅读写作','审核']
  const names={codex:'Codex',gemini:'Gemini'}
  const tiers=['unknown','free','plus','pro','ultra']
  const tier=x=>!x||x==='unknown'?'套餐未知':x[0].toUpperCase()+x.slice(1)
  const title=m=>m==='gemini-helium-low'?'Helium Low':m==='gemini-4-hydrogen-medium'?'Hydrogen Medium':m||'模型未知'
  const roles=(owners,id)=>stages.filter((_,i)=>owners[i]===id).join(' · ')||'未分配'
  const auto=['codex','gemini','codex']
  const panel=document.createElement('div')
  panel.id='assignBackdrop'
  panel.className='modal-backdrop hidden'
  document.body.append(panel)
  panel.innerHTML=`<form class="modal" id="assignment">
    <div class="modal-head"><h3>模型分工</h3><button type="button" class="btn-icon" id="closeAssign" aria-label="关闭设置">✕</button></div>
    <div class="modal-body">
      <div class="assign-switch"><label><input type="radio" name="mode" id="autoAssign" checked> 自动分配</label><label><input type="radio" name="mode" id="manualAssign"> 手动分配</label></div>
      <div class="field-row">
      <label class="field">Gemini 默认 CLI 模型<select id="prefWriter"></select></label>
      <label class="field">CLI 套餐（手动标注）<select id="prefTier"></select></label>
      </div>
      <label class="field-check"><input type="checkbox" id="prefWeb">CLI 余量为零时自动使用 Edge 的 Gemini 网页版</label>
      <div class="mini-note" id="autoNote"></div>
      <div id="manualSection" hidden>
        <div class="weightRow"><b id="codexValue"></b><b id="geminiValue"></b></div>
        <input id="weight" type="range" min="0" max="100" step="1" aria-label="Codex 职责权重">
        <div class="mini-note">权重较高的一方主导取舍。各阶段按下方分工执行，最终由你审批。</div>
        ${stages.map((s,i)=>`<div class="ownerRow"><label class="field">${s}<select id="owner${i}"><option value="codex">Codex</option><option value="gemini">Gemini</option></select></label><label class="field">补充职能（选填）<textarea id="note${i}" rows="2" maxlength="500" placeholder="${['明确任务范围、证据与验收标准','提取要点并撰写初稿','逐项复核事实并提出修改建议'][i]}"></textarea></label></div>`).join('')}
      </div>
      <div class="mini-note">保存后用于新任务，已入队任务和重试保持原分工。网页会接收该阶段所需的材料、规则和前序结果。</div>
      <div id="assignError" role="alert"></div>
    </div>
    <div class="modal-foot"><button class="btn-ghost" type="button" id="cancelAssign">取消</button><button class="btn-primary" id="saveAssign">保存分工</button></div>
  </form>`
  one('.gates-strip').innerHTML='<button class="btn-ghost" id="assignBtn" disabled>模型分工</button>'
  one('#cardClaude .model-row').insertAdjacentHTML('afterend','<div id="assignSummary" class="mini-note"></div>')
  one('#cardCodex .codex-tier-row').outerHTML='<div class="model-meta" id="codexIdentity"></div>'
  for(const id of ['Codex','Gemini']){
    one('#card'+id+' .model-meta').insertAdjacentHTML('afterend','<div class="assignmentLine"><b id="weight'+id+'"></b><span id="origin'+id+'"></span></div>')
  }
  function preview(){
    const manual=$('manualAssign').checked
    $('manualSection').hidden=!manual
    $('autoNote').hidden=manual
    const n=Number($('weight').value)
    $('codexValue').textContent='Codex '+n+'%'
    $('geminiValue').textContent='Gemini '+(100-n)+'%'
    $('weight').style.setProperty('--share',n+'%')
    const c=state.env?.weights?.cli[tiers.indexOf($('prefTier').value)]??55
    $('autoNote').textContent='Codex 规划与审核，Gemini 阅读写作。CLI 权重 '+c+'% / '+(100-c)+'%。'+($('prefWeb').checked?'网页按实测套餐分配，Plus 为 70% / 30%，Pro 与 Ultra 为 60% / 40%。':'')
    $('assignError').textContent=''
  }
  function open(){
    $('autoAssign').checked=prefs.mode==='auto'
    $('manualAssign').checked=prefs.mode==='manual'
    $('weight').value=prefs.codex
    $('prefWriter').value=prefs.writer
    $('prefTier').value=prefs.cliTier
    $('prefWeb').checked=prefs.webFallback
    prefs.owners.forEach((x,i)=>{$('owner'+i).value=x;$('note'+i).value=prefs.notes[i]})
    preview()
    panel.classList.remove('hidden')
  }
  function close(){panel.classList.add('hidden')}
  $('assignBtn').onclick=open
  $('cancelAssign').onclick=$('closeAssign').onclick=close
  $('assignment').oninput=preview
  $('weight').onchange=()=>{
    const n=Number($('weight').value)
    if(n===0||n===100)stages.forEach((_,i)=>$('owner'+i).value=n?'codex':'gemini')
  }
  $('assignment').onsubmit=async e=>{
    e.preventDefault()
    $('saveAssign').disabled=true
    try{
      const next=await api('preferences',{mode:$('manualAssign').checked?'manual':'auto',codex:Number($('weight').value),
        owners:stages.map((_,i)=>$('owner'+i).value),notes:stages.map((_,i)=>$('note'+i).value),
        writer:$('prefWriter').value,cliTier:$('prefTier').value,webFallback:$('prefWeb').checked})
      prefs=next
      close();toast('分工已保存，下次启动继续使用')
      await sync()
    }catch(e){$('assignError').textContent=e.message}finally{$('saveAssign').disabled=false}
  }
  function update(d){
    context=d
    prefs=d.preferences
    if(!prefs||!state.env?.weights)return
    if(!$('prefWriter').options.length){
      state.env.writers.filter(k=>k!=='codex').forEach(k=>$('prefWriter').add(new Option(title(k),k)))
      tiers.forEach(k=>$('prefTier').add(new Option(tier(k),k)))
    }
    $('assignBtn').disabled=false
    $('newTaskBtn').disabled=false
    const active=d.tasks.find(t=>t.status==='running')
    const manual=prefs.mode==='manual'
    const direct=active?.route?.path==='direct'
    const owners=!direct&&active?.owners&&active.mode==='manual'?active.owners:active?active.models.map(k=>k==='codex'?'codex':'gemini'):manual?prefs.owners:auto
    const pendingWeb=active?.attempts.at(-1)?.model?.startsWith('Gemini Web')
    const plannedWeb=(active?.webFallback??prefs.webFallback)&&!d.quotaError&&d.quota?.remaining===0
    const useWeb=owners.includes('gemini')&&(pendingWeb||active?.policy?.channel==='web'||(!active?.attempts.some(a=>a.route)&&plannedWeb))
    const web=active?.policy?.channel==='web'?active.policy:d.tasks.filter(t=>t.policy?.channel==='web').sort((a,b)=>(b.attempts.at(-1)?.start||0)-(a.attempts.at(-1)?.start||0))[0]?.policy
    state.geminiChannel=useWeb?'web':'cli'
    const webTier=active?.policy?.channel==='web'?web?.tier:d.webUsage?.tier&&d.webUsage.tier!=='unknown'?d.webUsage.tier:web?.tier
    const plan=useWeb?webTier||'unknown':active?.cliTier||prefs.cliTier
    const weight=active?.policy?.codex??(!active&&manual?prefs.codex:state.env.weights[useWeb?'web':'cli'][tiers.indexOf(plan)]??55)
    const info=active?.codexInfo||d.codexInfo
    $('codexIdentity').textContent=(info?.model||'CLI 默认模型')+' · ChatGPT '+tier(info?.tier)
    $('originCodex').textContent='官方 CLI · '+(!owners.includes('codex')?'未参与':active?'任务配置':'当前默认')
    one('#cardGemini .model-meta').textContent=useWeb?title(web?.model)+' · '+tier(plan)+' · 网页版':title(active?.preferences?.writer||active?.models.find(x=>x.startsWith('gemini-'))||prefs.writer)+' · '+tier(plan)+' · CLI'
    $('originGemini').textContent=!owners.includes('gemini')?'未参与':useWeb?(active?.policy?.channel==='web'?'网页已识别':web?'最近网页模型':'等待网页识别'):(plan==='unknown'?'套餐未指定':'套餐手动标注')
    for(const [id,label] of Object.entries(names)){
      const role=direct?(owners.includes(id)?'单模型直达':'未参与'):roles(owners,id)
      state[id+'Role']=role
      one('#card'+label+' .role-chip').textContent=role
      $('weight'+label).textContent='权重 '+(id==='codex'?weight:100-weight)+'%'
      one('.orbit-legend .'+id).parentElement.lastChild.textContent=' '+label+' · '+role
      const k=id==='codex'?'roleExec':'roleHub'
      I18N.zh[k]=I18N.en[k]=role
    }
    const flow=direct?names[owners[0]]+' 直达 → 人工决定':owners.map((k,i)=>names[k]+' '+stages[i]).join(' → ')+' → 人工决定'
    I18N.zh.orbitSub=I18N.en.orbitSub=flow
    one('.orbit-sub').textContent=flow
    $('assignSummary').textContent=active?'运行中 · '+active.id.slice(0,8)+' · '+(active.mode==='manual'?'手动':'自动'):'新任务 · '+(manual?'手动分配':'自动分配')
    $('assignBtn').textContent='调整权重与职能'
  }
  return {update,ready:()=>context&&update(context),get:()=>prefs}
}
