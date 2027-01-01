const test=require('node:test'),assert=require('node:assert/strict')
const {Queue}=require('./queue')
const {policy}=require('./routing')
const tick=()=>new Promise(r=>setImmediate(r))
function setup(rem,fail=false){
  let log=[]
  const q=new Queue([],{
    codex:{async run(p){log.push(p);return {text:'codex'}}},
    gem:{quota:async()=>({remaining:rem}),async run(){log.push('cli');return {text:'cli'}}}
  },()=>{},{async run(signal,prepare,send){
    log.push(prepare('plus','Helium'));send()
    if(fail)throw Error('timeout')
    return {text:'web draft'}
  }})
  const t=q.add({title:'task',source:'data',writer:'gem',cliTier:'plus',webFallback:true},'')
  return {q,t,log}
}
test('Plus CLI has equal roles; zero switches to web with Codex final edit',async()=>{
  const a=setup(1),b=setup(0)
  await tick()
  assert.equal(a.t.policy.codex,50);assert.equal(a.log[1],'cli')
  assert.equal(b.t.policy.codex,70);assert.equal(b.t.status,'review')
  assert.match(b.log[2],/定稿/);assert.match(b.log[2],/web draft/)
  assert.equal(b.t.attempts[1].called,false);assert.equal(b.t.attempts[2].called,true)
  assert.equal(policy('web','pro').codex,60)
})
test('uncertain delivery prevents silent resubmission',async()=>{
  const {t,q}=setup(0,true)
  await tick()
  assert.equal(t.status,'stuck');assert.ok(t.pendingWeb)
  assert.throws(()=>q.action({id:t.id,action:'retry'}),/网页可能已提交/)
})
test('unknown quota never sends to web',async()=>{
  const {t,log}=setup(undefined)
  await tick()
  assert.equal(t.status,'stuck');assert.equal(log.length,1)
})
