const test=require('node:test'),assert=require('node:assert/strict')
const {Queue,verdict}=require('./queue')
const {init}=require('./research')
const {DatabaseSync}=require('node:sqlite')
const tick=()=>new Promise(r=>setImmediate(r))
function make(audits,web=false,cap=2){
  const prompts=[]
  const q=new Queue([],{
    codex:{async run(p){prompts.push(p);return {text:prompts.length===1?'plan':audits.shift()}}},
    gem:{quota:async()=>({remaining:web?0:1}),async run(p){prompts.push(p);return {text:'draft '+prompts.length}}}
  },()=>{},{async run(s,prepare,send){prompts.push(prepare('plus','Helium'));send();return {text:'web '+prompts.length}}})
  const t=q.add({title:'test',writer:'gem',webFallback:true,source:'example',maxRounds:cap},'')
  return {q,t,prompts}
}
test('only unambiguous decisions trigger revision',()=>{
  for(const s of ['REVIEW=REVISE','建议修改','REVIEW=PASS\nREVIEW=REVISE\n理由','正文\nREVIEW=REVISE'])assert.equal(verdict(s),'UNKNOWN')
  assert.equal(verdict('REVIEW=HOLD\n缺材料'),'HOLD')
})
test('web rewrite uses original provider, previous evidence and one plan',async()=>{
  const {t,prompts}=make(['REVIEW=REVISE\n补单位','REVIEW=PASS\n核对无误'],true)
  await tick()
  assert.equal(t.round,2);assert.equal(t.history.length,1);assert.equal(t.status,'review')
  assert.match(prompts[3],/补单位/);assert.match(prompts[3],/web 2/)
  assert.match(prompts[4],/web 4/)
  assert.equal(t.outputs[0].text,'plan');assert.equal(prompts.length,5)
})
test('cap prevents infinite rewrites and human approval is never implicit',async()=>{
  const {q,t,prompts}=make(Array(4).fill('REVIEW=REVISE\n修改'),false,3)
  await tick()
  assert.equal(prompts.length,7);assert.equal(t.status,'review')
  assert.throws(()=>q.action({id:t.id,action:'revise',feedback:'再改'}))
})
test('human feedback becomes next draft instructions',async()=>{
  const {q,t,prompts}=make(['REVIEW=HOLD\n缺资料','REVIEW=PASS\n核对通过'])
  await tick()
  assert.equal(t.round,1)
  q.action({id:t.id,action:'revise',feedback:'标记为待核对'})
  await tick()
  assert.match(prompts[3],/标记为待核对/);assert.equal(t.decision,'PASS')
})
test('project paths cannot escape or select unsupported content',async()=>{
  const lib=init(new DatabaseSync(':memory:'))
  for(const name of ['../a.pdf','C:\\tmp\\private.txt','a.exe','.hidden\\b.md','a.txt:stream.md'])
    await assert.rejects(lib.read({project:'monitor',name}))
  assert.throws(()=>lib.register({root:'C:\\'}))
})
