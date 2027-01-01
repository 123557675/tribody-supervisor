const test=require('node:test'),assert=require('node:assert/strict')
const {activity,codexLimits,readWebRows}=require('./usage')
test('Codex windows separate zero from unreadable and use epoch seconds',()=>{
  const windows=codexLimits({rateLimits:{primary:{usedPercent:100,resetsAt:123,windowDurationMins:300},secondary:{usedPercent:null}}})
  assert.deepEqual(windows[0],{minutes:300,remaining:0,reset:123000})
  assert.equal(windows[1].remaining,null)
  assert.deepEqual(codexLimits(null),[])
})
test('Gemini independent web windows and reset order',()=>{
  const w=readWebRows(['当前用量已使用 1%重置时间：21:30','每周限额重置时间：12月30日17:30已使用 2%'],new Date(2026,11,28,18).getTime())
  assert.deepEqual(w.map(x=>x.remaining),[99,98])
  assert.equal(w[0].reset,new Date(2026,11,28,21,30).getTime())
  assert.equal(w[1].reset,new Date(2026,11,30,17,30).getTime())
  assert.equal(readWebRows(['每周限额已使用 200%'])[0].remaining,null)
})
test('no flow when idle, preflighting, waiting for retry, reviewing or stopped',()=>{
  const a={model:'codex',step:1,called:false}
  const task={step:1,status:'running',attempts:[a]}
  assert.equal(activity(null),null)
  assert.equal(activity(task),null)
  a.called=true
  assert.equal(activity(task).model,'codex')
  a.model='Gemini Web · Helium'
  assert.equal(activity(task).model,'gemini')
  a.end=100
  assert.equal(activity(task),null)
  delete a.end
  for(const status of ['queued','review','stuck','stopped','done'])assert.equal(activity({...task,status}),null)
})
