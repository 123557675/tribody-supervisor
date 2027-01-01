const {createHash}=require('node:crypto')
const digest=text=>createHash('sha256').update(text,'utf8').digest('hex')
const stages=['规划','阅读写作','审核']
const clip=(s,n)=>s.length<=n?s:s.slice(0,n)+'…（节录，完整记录见任务详情）'
function option(value){
  if(value==null)return ''
  if(typeof value!=='string'||value.length>1000)throw Error('交接要求每项最多 1000 字符')
  return value.trim()
}
// Offsets address the immutable submitted preview, including original CRLF and whitespace.
// Headers from papers.py are locators, not evidence of external verification.
function indexSource(source){
  const rows=[]
  let file='粘贴材料',locator='',start=0
  function add(end){
    let pos=start
    while(pos<end){
      let stop=Math.min(pos+1400,end)
      if(stop<end){
        const line=source.lastIndexOf('\n',stop-1)
        if(line>pos+700)stop=line+1
        if(/[\uD800-\uDBFF]/.test(source[stop-1]))stop--
      }
      const text=source.slice(pos,stop)
      if(text.trim())rows.push({id:'E'+(rows.length+1),file,locator:locator||'原文',start:pos,end:stop,hash:digest(text)})
      pos=stop
    }
  }
  for(const match of source.matchAll(/^(?:【文件 ([^\r\n】]+)】|〔([^\r\n〕]+)〕)[ \t]*\r?$/gm)){
    const headerOnly=/^【文件 [^\n]+】\s*$/.test(source.slice(start,match.index))
    if(!headerOnly||match[1]){add(match.index);start=match.index}
    if(match[1]){file=match[1];locator=''}
    else locator=match[2]
  }
  add(source.length)
  return rows
}
function createHandoff(t,opts={}){
  const ban=option(opts.forbidden),criteria=option(opts.acceptance)
  return {version:1,goal:t.title,forbidden:['禁止联网、使用工具、补造数据、引用、页码或因果关系。',ban].filter(Boolean),
    acceptance:['按目标完成交付，关键论断可回查原文，区分实测、推断和证据缺口。',criteria].filter(Boolean),
    sourceHash:digest(t.source),evidence:indexSource(t.source),completed:[],issues:[],receipts:[]}
}
function refs(text){
  return [...new Set(Array.from(text.matchAll(/\[(E[1-9]\d*)\]/g),m=>m[1]))]
}
function evidencePacket(t,h){
  const previous=t.history?.at(-1)
  const requested=refs(t.step===2?t.outputs[1].text:t.step===1&&previous?
    [previous.feedback,previous.audit.text,previous.draft.text].join('\n'):'')
  const lookup=new Map(h.evidence.map(e=>[e.id,e]))
  const missing=requested.filter(id=>!lookup.has(id))
  const wanted=requested.map(k=>lookup.get(k)).filter(Boolean)
  const direct=t.route?.path==='direct'
  const planning=!direct&&t.step===0
  const all=direct||t.step===1&&!previous
  const budget=planning?2200:all?Infinity:8500
  const items=[],ids=[]
  let used=0,partial=false
  // Total order for the first draft. For later stages show referenced passages first.
  let pool=planning||all?h.evidence:wanted.length?wanted:h.evidence
  if(planning&&pool.length>9){
    pool=Array.from({length:9},(_,i)=>h.evidence[Math.round(i*(h.evidence.length-1)/8)])
    partial=true
  }
  const included=new Set()
  for(const e of pool){
    let body=t.source.slice(e.start,e.end)
    const preview=planning&&body.length>150
    if(preview){body=clip(body,150);partial=true}
    const label=(all||e.file==='粘贴材料'||body.startsWith('【文件 ')?'':e.file+' ')+
      (e.locator==='原文'||body.includes('〔'+e.locator+'〕')?'':e.locator+' ')
    const line='['+e.id+'] '+label+body
    if(used+line.length>budget){partial=true;break}
    used+=line.length;items.push(line);ids.push(e.id);included.add(e.id)
  }
  const omitted=wanted.filter(e=>!included.has(e.id)).map(e=>e.id)
  const complete=!partial&&items.length===h.evidence.length
  const gaps=[...missing.map(id=>id+' 不在原文索引'),...omitted.map(id=>id+' 未随包提供')]
  if(!complete&&!planning&&!wanted.length)gaps.push('长材料未提供可定位的引用，无法完整复核')
  return {ids,complete,gaps,body:items.join('\n'),scope:(complete?'全部':'部分')+' · '+items.length+'/'+h.evidence.length+' 段'+(planning?'，仅用于规划':'，只核验所见内容，不声称已核对未提供的段落')}
}
function prepare(t){
  const h=t.handoff??=createHandoff(t)
  if(digest(t.source)!==h.sourceHash)throw Error('交接单原文与保存版本不一致，请核查')
  const packet=evidencePacket(t,h)
  const previous=t.history?.at(-1)
  const brief={任务目标:h.goal,禁止事项:h.forbidden,验收标准:h.acceptance,轮次:t.round,当前阶段:t.route?.path==='direct'?'单模型直达':stages[t.step],
    已完成事项:h.completed.slice(-3),待解决问题:[...h.issues,...packet.gaps].slice(0,8),
    精简回执:h.receipts.slice(-2).map(r=>r.label+' · '+r.chars+' 字符 · '+r.hash.slice(0,12)),
    证据范围:packet.scope,原文证据索引及材料:packet.body,规则:t.rules,
    规划:t.step?clip(t.outputs[0].text,1200):undefined,
    稿件:t.step===2?t.outputs[1].text:undefined,
    返修:t.step===1&&previous?{前稿:previous.draft.text,上轮审核:clip(previous.audit.text,1600),人工意见:previous.feedback}:undefined}
  const {body,...scope}=packet
  return {brief,scope}
}
function record(t,result,model,scope){
  const h=t.handoff
  const label='第 '+(t.round||1)+' 轮'+(t.route?.path==='direct'?'单模型直达':stages[t.step])
  const cited=refs(result.text)
  const available=new Set(scope.ids)
  const warnings=[...scope.gaps,...cited.filter(id=>!available.has(id)).map(id=>id+' 未在本阶段原文中提供')]
  const summary=clip(result.text.replace(/\s+/g,' ').trim(),150)
  const receipt={label,round:t.round||1,step:t.step,model,summary,cited,scope:scope.scope,provided:scope.ids,
    warnings,chars:result.text.length,hash:digest(result.text)}
  h.completed.push(label)
  h.receipts.push(receipt)
  h.issues=warnings.slice()
  if(t.step===1&&!cited.length)h.issues.push('稿件无 [E编号] 引用，请按所附原文逐项核对。')
  if(t.step===2){
    const previous=h.receipts.at(-2)
    if(previous?.step===1)h.issues.push(...previous.warnings)
    if(t.decision!=='PASS')h.issues.push(summary)
    if(h.issues.length&&t.decision==='PASS')t.decision='HOLD'
    receipt.decision=t.decision
  }
}
module.exports={createHandoff,prepare,record,indexSource,digest}
