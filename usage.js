// Store only quota windows and timestamps, never raw account responses.
const validPct=x=>Number.isFinite(x)&&x>=0&&x<=100
function codexLimits(result){
  const limits=result?.rateLimitsByLimitId?.codex??result?.rateLimits
  if(!limits||limits.limitId&&limits.limitId!=='codex')return []
  return [limits.primary,limits.secondary].filter(Boolean).map(w=>({
    minutes:Number.isInteger(w.windowDurationMins)?w.windowDurationMins:null,
    remaining:validPct(w.usedPercent)?100-w.usedPercent:null,
    reset:Number.isSafeInteger(w.resetsAt)&&w.resetsAt>0?w.resetsAt*1000:null
  }))
}
function readWebRows(rows,at=Date.now()){
  if(!Array.isArray(rows))return []
  const result=[]
  for(const row of rows){
    if(typeof row!=='string')continue
    const type=row.startsWith('当前用量')?'current':row.startsWith('每周限额')?'weekly':null
    if(!type||result.some(x=>x.type===type))continue
    const used=Number(row.match(/已使用\s*(\d{1,3}(?:\.\d+)?)\s*%/)?.[1])
    const m=row.match(/重置时间[：:]\s*(?:(\d{1,2})月(\d{1,2})日\s*)?(\d{1,2}):(\d{2})/)
    let reset=null
    if(m&&+m[3]<24&&+m[4]<60){
      const d=new Date(at)
      if(m[1]){
        if(d.getMonth()===11&&+m[1]===1)d.setFullYear(d.getFullYear()+1)
        d.setMonth(+m[1]-1,+m[2])
      }
      d.setHours(+m[3],+m[4],0,0)
      if((!m[1]||d.getMonth()===+m[1]-1&&d.getDate()===+m[2])&&d.getTime()>at)reset=d.getTime()
    }
    result.push({type,remaining:validPct(used)?100-used:null,reset})
  }
  return result
}
function activity(task){
  const a=task?.attempts.at(-1)
  if(!task||task.status!=='running'||!a?.called||a.end||a.step!==task.step)return null
  return {id:task.id,model:a.model==='codex'?'codex':'gemini',step:task.step}
}
module.exports={codexLimits,readWebRows,activity}
