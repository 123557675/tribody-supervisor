const test=require('node:test')
const assert=require('node:assert/strict')
const {defaults,validate}=require('./settings')
const {Queue}=require('./queue')
const tick=()=>new Promise(resolve=>setImmediate(resolve))
const job={title:'test',source:'text',writer:defaults.writer,webFallback:true}
function setup(remaining){
  const calls=[]
  const providers={
    codex:{run:async(p,s,m)=>{calls.push(['codex',p,m]);return {text:'codex result'}}},
    [defaults.writer]:{quota:async()=>({remaining}),run:async p=>{calls.push(['cli',p]);return {text:'gem result'}}}
  }
  const web={run:async(signal,prepare,send)=>{
    const p=prepare('plus','Helium')
    send();calls.push(['web',p]);return {text:'web result'}
  }}
  return {q:new Queue([],providers,()=>{},web),providers,calls}
}
test('manual role changes route actual stages, preserve task snapshot and use selected model',async()=>{
  const {q,providers,calls}=setup(0)
  const s=validate({...defaults,mode:'manual',codex:39,owners:['gemini','codex','gemini'],notes:['plan-note','draft-note','audit-note']},providers)
  const t=q.add(job,'',s,{model:'model-name',tier:'plus'})
  s.owners[2]='codex';s.notes[1]='changed'
  await tick()
  assert.deepEqual(calls.map(c=>c[0]),['web','codex','web'])
  assert.equal(calls[1][2],'model-name')
  assert.match(calls[1][1],/draft-note/);assert.match(calls[1][1],/web result/)
  assert.match(calls[2][1],/audit-note/);assert.match(calls[2][1],/codex result/)
  assert.equal(t.policy.gemini,61);assert.equal(t.status,'review')
})
test('auto ignores saved manual roles, respects CLI tier',async()=>{
  const {q,providers,calls}=setup(1)
  const t=q.add({...job,cliTier:'plus'},'',validate({...defaults,owners:['gemini','codex','gemini']},providers))
  await tick()
  assert.equal(t.policy.codex,50);assert.deepEqual(calls.map(c=>c[0]),['codex','cli','codex'])
})
test('reject inconsistent weights and invalid roles',()=>{
  const {providers}=setup(1)
  for(const part of [{codex:101},{codex:-1},{codex:0},{owners:['x','codex','gemini']},{notes:['x'.repeat(501),'','']}])
    assert.throws(()=>validate({...defaults,mode:'manual',...part},providers))
})
test('single-model execution never routes to the other model',async()=>{
  const {q,providers,calls}=setup(0)
  const t=q.add(job,'',validate({...defaults,mode:'manual',codex:100,owners:Array(3).fill('codex')},providers))
  await tick()
  assert.deepEqual(calls.map(c=>c[0]),Array(3).fill('codex'))
  assert.equal(t.policy.codex,100)
})
