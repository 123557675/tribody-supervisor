const test=require('node:test'),assert=require('node:assert/strict')
const {DatabaseSync}=require('node:sqlite')
const {Queue}=require('./queue')
const tick=()=>new Promise(r=>setImmediate(r))
const job={title:'test',source:'样点 12 mm',writer:'gem',requestId:'first',maxRounds:2}
const ok=text=>({text})
function fixture(){
  const db=new DatabaseSync(':memory:')
  db.exec('CREATE TABLE tasks(id TEXT PRIMARY KEY,body TEXT)')
  const save=t=>db.prepare('INSERT OR REPLACE INTO tasks VALUES (?,?)').run(t.id,JSON.stringify(t))
  const read=()=>db.prepare('SELECT body FROM tasks').all().map(row=>JSON.parse(row.body))
  const calls=[]
  const providers={
    codex:{waitForLogin:true,async run(p,s,m,onCall){
      onCall()
      const audit=p.includes('REVIEW=PASS')
      calls.push(audit?'audit':'plan')
      return ok(audit?'REVIEW=PASS\n支持 [E1]':'plan')
    }},
    gem:{async run(p,s,m,onCall){onCall();calls.push('write');return ok('稿件 [E1]')}}
  }
  return {read,save,calls,providers,restart:(web)=>new Queue(read(),providers,save,web)}
}
test('identical API payloads collapse across clicks, lost replies, different client IDs, restart and changed defaults',async()=>{
  const f=fixture(),q=f.restart()
  const submit=(queue,b)=>queue.submit(b,()=>[b,'rules'])
  const a=submit(q,job)
  const second={...job,requestId:'second'}
  assert.equal(submit(q,second).id,a.id)
  assert.equal(submit(q,{...job,requestId:undefined}).id,a.id)
  await tick()
  const restored=f.restart()
  assert.equal(restored.submit(second,()=>{throw Error('must not recompute defaults')}).id,a.id)
  assert.throws(()=>submit(restored,{...job,title:'different'}),e=>e.statusCode===409)
  assert.equal(f.read().length,1)
  assert.deepEqual(f.calls,['plan','write','audit'])
  assert.notEqual(submit(restored,{...job,requestId:'third',source:'13 mm'}).id,a.id)
  await tick()
})
test('CLI delivery ambiguity survives restart; confirm once and never replay a completed stage',async()=>{
  const f=fixture(),original=f.providers.gem.run
  f.providers.gem.run=async (p,s,m,send)=>{
    send()
    assert.equal(f.read()[0].pendingCall.stage,f.read()[0].id+':1:1')
    f.calls.push('uncertain')
    throw Object.assign(Error('connection reset'),{transient:true})
  }
  const t=f.restart().add({...job,retry:true},'')
  await tick()
  assert.equal(t.status,'stuck');assert.equal(t.step,1)
  f.providers.gem.run=original
  const q=f.restart(),retry={id:t.id,action:'retry',expectedVersion:t.events.length,requestId:'retry'}
  assert.throws(()=>q.action(retry),/模型可能/)
  retry.confirmResend=true
  q.action(retry)
  assert(q.action(retry).reused)
  await tick()
  assert(f.restart().action(retry).reused)
  assert.deepEqual(f.calls,['plan','uncertain','write','audit'])
  assert.equal(f.read()[0].handoff.receipts.length,3)
})
test('crash in browser before sending acknowledgement cannot trigger silent resubmission',async()=>{
  const f=fixture()
  f.providers.gem.quota=async()=>({remaining:0})
  let beforeAck
  const web={async run(s,prepare,ack,before){
    prepare('plus','Helium');before();beforeAck=f.read()[0]
    throw Error('lost acknowledgement')
  }}
  f.restart(web).add({...job,webFallback:true},'')
  await tick()
  assert(beforeAck.pendingWeb&&beforeAck.pendingCall)
  f.save(beforeAck)
  const q=f.restart(web)
  assert.equal(q.tasks[0].status,'stuck')
  assert.throws(()=>q.action({id:beforeAck.id,action:'retry'}),/网页可能/)
  assert.deepEqual(f.calls,['plan'])
})
test('persisted receipts repair stale stage position but corrupted results block recovery',async()=>{
  const f=fixture()
  const t=f.restart().add(job,'')
  await tick()
  const saved=f.read()[0]
  saved.status='running';saved.step=1;f.save(saved)
  const q=f.restart()
  assert.equal(q.tasks[0].step,3);assert.equal(q.tasks[0].status,'review')
  q.tasks[0].outputs[1].text='tampered'
  assert.throws(()=>q.action({id:t.id,action:'approve'}),/不一致/)
  saved.outputs.pop();f.save(saved)
  assert.throws(()=>f.restart().action({id:t.id,action:'retry'}),/缺少对应正文/)
  assert.equal(f.calls.length,3)
})
test('old review actions cannot trigger another revision or approve the wrong round',async()=>{
  const f=fixture(),q=f.restart(),t=q.add({...job,maxRounds:4},'')
  await tick()
  const rev={id:t.id,action:'revise',feedback:'补单位',requestId:'rev',expectedVersion:t.events.length}
  q.action(rev);await tick()
  const q2=f.restart()
  assert(q2.action(rev).reused)
  assert.throws(()=>q2.action({...rev,requestId:'other'}),/状态已更新/)
  assert.throws(()=>q2.action({...rev,action:'approve',requestId:'old'}),/状态已更新/)
  assert.deepEqual(f.calls,['plan','write','audit','write','audit'])
  assert.equal(q2.tasks[0].history.length,1)
})
test('a failed pre-dispatch save prevents the model invocation',async()=>{
  const f=fixture()
  let once=true
  const q=new Queue([],f.providers,t=>{
    if(once&&t.pendingCall){once=false;throw Error('storage unavailable')}
    f.save(t)
  })
  const t=q.add(job,'')
  await tick()
  assert.equal(t.status,'stuck')
  assert.equal(f.calls.length,0)
})
test('resume after a preflight quota failure starts only the missing writer and reviewer',async()=>{
  const f=fixture()
  f.providers.gem.quota=async()=>({remaining:0})
  const task=f.restart().add(job,'')
  await tick()
  f.providers.gem.quota=async()=>({remaining:1})
  f.restart().action({id:task.id,action:'retry'})
  await tick()
  assert.deepEqual(f.calls,['plan','write','audit'])
})
test('stopping during a call preserves uncertainty and drops late results',async()=>{
  const f=fixture(),q=f.restart()
  const task=q.add(job,'')
  q.action({id:task.id,action:'stop'})
  await tick()
  const next=f.restart()
  assert.equal(next.tasks[0].outputs.length,0)
  assert.throws(()=>next.action({id:task.id,action:'retry'}),/模型可能/)
  assert.equal(f.calls.length,1)
})
