const test=require('node:test')
const assert=require('node:assert/strict')
const {DatabaseSync}=require('node:sqlite')
const {Queue}=require('./queue')
const choose=require('./public/task-route')
const {defaults}=require('./settings')
const tick=()=>new Promise(resolve=>setImmediate(resolve))
const job={requestId:'simple',title:'文字润色',source:'明早九点开会。',writer:'gem',maxRounds:3}
function fixture(){
  const db=new DatabaseSync(':memory:')
  db.exec('CREATE TABLE tasks(id TEXT PRIMARY KEY,body TEXT)')
  const save=t=>db.prepare('INSERT OR REPLACE INTO tasks VALUES (?,?)').run(t.id,JSON.stringify(t))
  const read=()=>db.prepare('SELECT body FROM tasks').all().map(r=>JSON.parse(r.body))
  const calls=[]
  const run=model=>async(input,signal,name,begin)=>{
    begin();calls.push({model,input})
    return {text:input.includes('REVIEW=PASS')?'REVIEW=PASS\n符合要求':'一次处理结果',usage:{output_tokens:6}}
  }
  const providers={codex:{run:run('codex'),waitForLogin:true},gem:{quota:async()=>({remaining:1}),run:run('gem')}}
  const restart=web=>new Queue(read(),providers,save,web)
  return {providers,read,save,restart,calls}
}
test('conservative rules favor full workflow for uncertainty, citations, research, multiple sources and length',()=>{
  for(const title of ['润色这段文字，保留原意。','短文总结','整理以下文本的格式。','请把下面这篇短文总结为三点'])
    assert.equal(choose({...job,title}).path,'direct',title)
  for(const change of [{title:'处理一下'},{title:'润色并补充结论'},{acceptance:'核查参考资料'},
    {template:'引用核查'},{source:'10.1234/abc'},{source:'研究结果表明…'},{source:'文中[3]'},
    {source:'【文件 一】\n材料\n【文件 二】\n材料'},{source:'x'.repeat(3001)}])
    assert.equal(choose({...job,...change}).path,'full',JSON.stringify(change).slice(0,40))
  assert.equal(choose({...job,title:'润色论文并核验引用',routeMode:'direct'}).path,'full')
  assert.throws(()=>choose({...job,routeMode:'other'}))
})
test('simple job sends full text once, with one genuine receipt and human approval only',async()=>{
  const f=fixture(),q=f.restart()
  const t=q.add({...job,source:'文字'.repeat(1450)+'最后一句。'},'')
  await tick()
  assert.equal(t.route.path,'direct')
  assert.equal(f.calls.length,1)
  assert.match(f.calls[0].input,/最后一句/)
  assert.doesNotMatch(f.calls[0].input,/REVIEW=PASS|只制定简明写作规划/)
  assert.equal(t.handoff.receipts.length,1)
  assert.deepEqual(t.handoff.receipts[0].provided,t.handoff.evidence.map(e=>e.id))
  assert.match(t.handoff.receipts[0].label,/单模型直达/)
  assert.equal(t.status,'review');assert.equal(t.step,1)
  assert.equal(t.outputs.length,1);assert.equal(t.attempts[0].usage.output_tokens,6)
  assert.throws(()=>q.action({id:t.id,action:'revise',feedback:'改'}))
  q.action({id:t.id,action:'approve'});assert.equal(t.status,'done')
})
test('explicit full override and uncertain auto both keep the original three calls',async()=>{
  for(const more of [{routeMode:'full'},{title:'引用核验'},{title:'未知工作'}]){
    const f=fixture(),t=f.restart().add({...job,...more},'')
    await tick()
    assert.equal(t.route.path,'full')
    assert.deepEqual(f.calls.map(x=>x.model),['codex','gem','codex'])
    assert.equal(t.status,'review')
    assert.equal(t.handoff.receipts.length,3)
  }
})
test('manual direct selects a model without altering saved roles or weights',async()=>{
  const f=fixture(),q=f.restart()
  const prefs={...defaults,mode:'manual',writer:'gem',codex:63}
  const before=structuredClone(prefs)
  const t=q.add({...job,title:'请优化措辞',routeMode:'direct',directModel:'codex'},'',prefs)
  await tick()
  assert.deepEqual(f.calls.map(c=>c.model),['codex'])
  assert.deepEqual(prefs,before);assert.deepEqual(t.preferences,before)
  assert.throws(()=>q.add({...job,requestId:'bad',directModel:'__proto__'},'',prefs))
  assert.throws(()=>q.add({...job,title:'请优化措辞',routeMode:'full',directModel:'codex'},'',prefs),e=>e.statusCode===409)
})
test('quota failure on a pinned model pauses and resumes without switching provider',async()=>{
  const f=fixture(),web={run:async()=>assert.fail('pinned request switched to web')}
  f.providers.gem.quota=async()=>({remaining:0,reset:Date.now()})
  const t=f.restart(web).add({...job,directModel:'gem',webFallback:true},'')
  await tick()
  assert.equal(t.status,'stuck');assert.equal(f.calls.length,0)
  f.providers.gem.quota=async()=>({remaining:1})
  const q=f.restart(web)
  q.action({id:t.id,action:'retry',webFallback:true})
  await tick()
  assert.equal(q.tasks[0].webFallback,false)
  assert.equal(q.tasks[0].status,'review')
  assert.deepEqual(f.calls.map(c=>c.model),['gem'])
})
test('direct web fallback uses one model; lost result prevents replay after restart',async()=>{
  const f=fixture();let sends=0
  f.providers.gem.quota=async()=>({remaining:0})
  const web={async run(signal,prepare,ack,before){
    assert.match(prepare('plus','Helium'),/明早九点/)
    before();ack();sends++
    if(sends===1)throw Error('lost')
    return {text:'校订稿'}
  }}
  const t=f.restart(web).add({...job,webFallback:true},'')
  await tick()
  const retry={id:t.id,action:'retry',requestId:'confirm',expectedVersion:t.events.length}
  const q=f.restart(web)
  assert.throws(()=>q.action(retry),/网页可能/)
  assert.equal(sends,1)
  retry.confirmResend=true;q.action(retry)
  await tick();assert(q.action(retry).reused)
  assert.equal(sends,2);assert.equal(f.calls.length,0)
  assert.equal(q.tasks[0].outputs.length,1)
  assert.equal(q.tasks[0].status,'review')
})
test('client retries, aliases, stale pointer and restart reuse the same direct result',async()=>{
  const f=fixture(),q=f.restart()
  const t=q.add(job,'')
  for(let i=0;i<5;i++)assert.equal(q.add({...job,requestId:'click'+i},'').id,t.id)
  await tick()
  const stored=f.read()[0]
  stored.step=0;stored.status='running';f.save(stored)
  const restarted=f.restart()
  assert.equal(restarted.tasks[0].status,'review')
  assert.equal(restarted.add(job,'').id,t.id)
  assert.equal(f.calls.length,1)
  restarted.tasks[0].outputs[0].text='unexpected edit'
  assert.throws(()=>restarted.action({id:t.id,action:'approve'}),/不一致/)
})
test('CLI connection reset after dispatch cannot automatically replay a direct task',async()=>{
  const f=fixture();let calls=0
  f.providers.gem.run=async(p,s,m,begin)=>{begin();calls++;throw Object.assign(Error('lost'),{transient:true})}
  const t=f.restart().add({...job,retry:true},'')
  await tick()
  assert.equal(t.status,'stuck')
  assert.throws(()=>f.restart().action({id:t.id,action:'retry'}),/模型可能/)
  assert.equal(calls,1)
})
