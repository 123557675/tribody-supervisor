const {test}=require('node:test'),assert=require('node:assert/strict')
const {Queue}=require('./queue')
const {createHandoff,digest,prepare}=require('./handoff')
const tick=()=>new Promise(resolve=>setImmediate(resolve))
const source=Array.from({length:20},(_,i)=>'【文件 文献'+i+'.pdf】\r\n〔PDF 第'+(i+1)+'页〕\r\n样点'+i+'：'+String(i%10).repeat(880)).join('\r\n')
const job={title:'核对观测',source,forbidden:'禁止推断因果',acceptance:'逐项给出位置',writer:'gem'}
async function run(draft,review){
  const prompts=[]
  const model={async run(input){prompts.push(input);return {text:['规划',draft,review][prompts.length-1]}}}
  const t=new Queue([],{codex:model,gem:model},()=>{}).add(job,'真实来源')
  await tick()
  return {t,prompts}
}
test('stable source offsets and digests survive CRLF, tables and OCR',()=>{
  const s='【文件 表.xlsx】\n〔表1 行 1〕\nA=0\n〔表1 行 2〕\nA=1\n【文件 图片】\n〔图像 1 · OCR 待核对〕\n样点'+ '🌏'.repeat(1500)
  const h=createHandoff({title:'test',source:s})
  assert.equal(h.evidence.map(e=>s.slice(e.start,e.end)).join(''),s)
  assert.match(h.evidence[2].locator,/OCR/)
  for(const e of h.evidence){
    const text=s.slice(e.start,e.end)
    assert(!/[\ud800-\udbff]$/.test(text));assert.equal(e.hash,digest(text))
  }
  assert.throws(()=>prepare({source:s+'!',handoff:h}),/不一致/)
})
test('plan samples, first writer gets every source once, audit retrieves cited passages',async()=>{
  const {t,prompts}=await run('第 20 页 [E20]','REVIEW=PASS\n支持 [E20]')
  assert.equal(t.handoff.evidence.length,20)
  assert.equal(t.handoff.receipts.length,3)
  assert.equal(t.decision,'PASS')
  assert.equal(t.handoff.goal,job.title)
  assert(prompts[0].length<3500)
  for(const p of prompts){assert.match(p,/禁止推断因果/);assert.match(p,/逐项给出位置/)}
  for(const e of t.handoff.evidence)assert.equal(prompts[1].split('样点'+(Number(e.id.slice(1))-1)+'：').length,2)
  assert(!prompts[2].includes('样点0：'));assert.match(prompts[2],/样点19：/)
  assert.deepEqual(t.handoff.receipts[2].provided,['E20'])
  assert.equal(t.handoff.sourceHash,digest(source))
  assert.equal(t.source,source)
  assert(prompts.reduce((sum,p)=>sum+p.length,0)<source.length*1.5)
})
test('unknown, missing and over-budget evidence cannot yield an unqualified PASS',async()=>{
  for(const draft of ['无编号','证据 [E404] [E1]',Array.from({length:20},(_,i)=>'[E'+(i+1)+']').join(' ')]){
    const {t}=await run(draft,'REVIEW=PASS\n已检查')
    assert.equal(t.decision,'HOLD')
    assert(t.handoff.issues.length)
  }
})
test('receipt does not duplicate material or drafts in the handoff',async()=>{
  const {t}=await run('x'.repeat(4200)+' [E1]','REVIEW=HOLD\n缺失第二次观测的日期')
  assert(t.handoff.receipts.every(r=>r.summary.length<200))
  assert(t.handoff.issues.join('').includes('日期'))
  assert(!JSON.stringify(t.handoff).includes('x'.repeat(500)))
})
test('stored offsets use the actual submitted text rather than a trimmed copy',async()=>{
  const input=' \r\n〔PDF 第2页〕\r\n  15 mm   \r\n'
  const model={run:async()=>({text:'test'})}
  const task=new Queue([],{codex:model,gem:model},()=>{}).add({...job,source:input},'')
  await tick()
  assert.equal(task.source,input)
  assert.equal(task.handoff.sourceHash,digest(input))
  const ref=task.handoff.evidence[0]
  assert.equal(ref.start,3)
  assert.equal(ref.hash,digest(input.slice(ref.start,ref.end)))
})
