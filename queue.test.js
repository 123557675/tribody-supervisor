const test=require('node:test'),assert=require('node:assert/strict')
const {Queue}=require('./queue')
const {parseGemini,parseCodex}=require('./providers')
const job={title:'test',source:'source',writer:'gemini'}
const result=text=>({text,usage:{output_tokens:2}})
const tick=()=>new Promise(resolve=>setImmediate(resolve))
function make(gemini,run=async()=>result('plan')){
  return new Queue([],{codex:{run},gemini},()=>{})
}
test('handoff, FIFO, explicit review and rejection',async()=>{
  const calls=[]
  const q=make({run:async p=>{assert.match(p,/plan/);calls.push('write');return result('draft')}},async p=>{
    if(p.includes('draft')){calls.push('audit');return result('audit')}
    calls.push('plan');return result('plan')
  })
  const a=q.add(job,''),b=q.add(job,'')
  assert.equal(b.status,'queued')
  assert.throws(()=>q.action({id:b.id,action:'approve'}))
  await tick();await tick()
  assert.deepEqual(calls,['plan','write','audit','plan','write','audit'])
  assert.equal(a.status,'review')
  q.action({id:a.id,action:'approve'})
  q.action({id:b.id,action:'reject'})
  assert.equal(a.status,'done');assert.equal(b.status,'rejected')
  assert.throws(()=>q.action({id:b.id,action:'retry'}))
})
test('zero quota blocks generation, retry resumes only writer',async()=>{
  let remaining=0,writes=0
  const q=make({quota:async()=>({remaining,reset:new Date()}),run:async()=>{writes++;return result('draft')}})
  const t=q.add(job,'')
  await tick()
  assert.equal(t.status,'stuck');assert.equal(writes,0)
  remaining=1;q.action({id:t.id,action:'retry'})
  await tick()
  assert.equal(t.status,'review');assert.equal(writes,1)
  assert.deepEqual(t.attempts.map(a=>a.step),[0,1,1,2])
})
test('stop prevents late output, interrupted task requires retry',async()=>{
  const q=make({},async()=>result('late'))
  const t=q.add(job,'')
  q.action({id:t.id,action:'stop'})
  await tick()
  assert.equal(t.status,'stopped');assert.equal(t.step,0)
  t.status='running'
  new Queue([t],q.providers,()=>{})
  assert.equal(t.status,'stuck')
})
test('one transient retry, then stop',async()=>{
  const q=make({run:async()=>{throw Object.assign(Error('network'),{transient:true})}})
  const t=q.add({...job,retry:true},'')
  await new Promise(resolve=>setTimeout(resolve,3150))
  assert.equal(t.status,'stuck')
  assert.equal(t.attempts.length,3)
})
test('CLI responses must be complete and writer is allowlisted',()=>{
  assert.throws(()=>make({}).add({...job,writer:'__proto__'},''))
  assert.throws(()=>parseCodex('{"type":"turn.failed"}'))
  assert.throws(()=>parseGemini('{"event":"result","result":{"status":"ERROR"}}'))
  assert.equal(parseGemini('{"event":"result","result":{"status":"SUCCESS","response":"ok"}}').text,'ok')
})
