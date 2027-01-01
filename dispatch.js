const {digest}=require('./handoff')
const conflict=message=>Object.assign(Error(message),{statusCode:409})
function key(value){
  if(typeof value!=='string'||!/^[A-Za-z0-9:_-]{1,128}$/.test(value))throw Error('请求编号无效')
  return value
}
function fingerprint(input){
  return digest(JSON.stringify(input,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?
    Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v))
}
// Serialize submission lookup and insert in one synchronous turn of the existing
// exclusive SQLite writer. An explicit request id remains replayable after restart.
function submit(queue,request,resolve){
  const {requestId,...body}=request
  const id=requestId==null?null:key(requestId)
  const hash=fingerprint(body)
  if(id){
    const known=queue.tasks.find(t=>t.submission?.ids.includes(id))
    if(known){
      if(known.submission.hash!==hash)throw conflict('同一提交编号的内容已改变，请重新提交')
      return {id:known.id,reused:true}
    }
  }
  const [input,rules,prefs,info]=resolve()
  const signature=fingerprint([hash,rules,prefs])
  const prior=queue.tasks.find(t=>t.submission?.signature===signature&&(
    !['done','rejected','stopped'].includes(t.status)||Date.now()-t.created<600000||t.pendingCall))
  if(prior){
    if(id){
      if(prior.submission.ids.length>=256)throw conflict('重复提交过多，请查看已有任务 '+prior.id)
      prior.submission.ids.push(id)
      try{queue.save(prior)}catch(e){prior.submission.ids.pop();throw e}
    }
    return {id:prior.id,reused:true}
  }
  const task=queue.add(input,rules,prefs,info,{hash,signature,ids:id?[id]:[]})
  return {id:task.id,reused:false}
}
const stageCount=t=>t.route?.path==='direct'?1:3
const stageId=t=>[t.id,t.step===0?1:t.round||1,t.step].join(':')
function verify(t){
  if(t.handoff&&digest(t.source)!==t.handoff.sourceHash)throw conflict('原文已变化，禁止自动重发')
  if(!Array.isArray(t.outputs)||t.outputs.length<t.step||t.outputs.length>stageCount(t))throw conflict('阶段输出缺失，请人工核对')
  const receipts=t.handoff?.receipts||[]
  for(let i=0;i<t.outputs.length;i++){
    const r=receipts.find(x=>x.step===i&&x.round===(i===0?1:t.round||1))
    const text=t.outputs[i]?.text
    if(typeof text!=='string'||!text.trim()||r&&digest(text)!==r.hash||!r&&i>=(t.receiptStart??3))
      throw conflict('阶段回执与已保存结果不一致，已阻止重新调用')
  }
  if(receipts.some(r=>r.step>=t.outputs.length&&r.round===(t.round||1)))
    throw conflict('存在已完成回执但缺少对应正文，请人工核对')
  // A saved complete output takes precedence over a lagging stage pointer.
  if(t.outputs.length>t.step){
    t.step=t.outputs.length
    t.pendingCall=null
    t.pendingWeb=false
  }
  if(t.pendingCall&&t.pendingCall.stage!==stageId(t))throw conflict('发送记录与当前阶段不符，请人工核对')
}
function recover(t){
  verify(t)
  const last=t.attempts.at(-1)
  if(!t.pendingCall&&t.step<stageCount(t)&&last&&last.step===t.step&&(last.round||1)===(t.round||1)&&
     (last.called||!last.end&&t.status==='running')&&!last.safeRetry){
    t.pendingCall={stage:stageId(t),model:last.model,started:last.start,legacy:true}
  }
  return t.step===stageCount(t)?'已保存所有阶段结果，请人工审核':
    t.pendingCall||t.pendingWeb?'上次调用结果未确认，请先核对再决定是否重发':'服务重启，确认后从未完成阶段继续'
}
module.exports={submit,stageCount,stageId,verify,recover,key,fingerprint,conflict}
