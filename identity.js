const {codexLimits}=require('./usage')
const {spawn}=require('node:child_process')
const {createInterface}=require('node:readline')
function identify(file,options){
  return new Promise(resolve=>{
    const proc=spawn(file,['app-server','--listen','stdio://'],{...options,windowsHide:true,stdio:['pipe','pipe','ignore']})
    let closed=false,retries=0
    const seen=new Set(),info={model:null,tier:null}
    function finish(){
      if(closed)return
      closed=true
      clearTimeout(timer)
      proc.stdin.end()
      const kill=setTimeout(()=>{if(proc.exitCode===null)proc.kill()},1500)
      kill.unref()
      resolve(info)
    }
    const timer=setTimeout(finish,18000)
    proc.on('error',finish).on('close',finish)
    proc.stdin.on('error',finish)
    const send=(method,params,id)=>proc.stdin.write(JSON.stringify({method,params,id})+'\n')
    createInterface({input:proc.stdout}).on('line',line=>{
      if(closed)return
      let msg
      try{msg=JSON.parse(line)}catch{return}
      const {result,id}=msg
      if(id===1){
        if(!result)return finish()
        send('initialized',{})
        send('account/read',{refreshToken:false},2)
        send('model/list',{},3)
        send('account/rateLimits/read',{},4)
      }
      if(id===2||id===3||id===4){
        if(id===4){
          info.limits=codexLimits(result)
          if(!info.limits.length&&retries<2){
            retries++
            const retry=setTimeout(()=>{if(!closed)send('account/rateLimits/read',{},4)},1200*retries)
            retry.unref()
            return
          }
          info.at=Date.now()
        }
        if(id===2&&result?.account?.type==='chatgpt')info.tier=result.account.planType||null
        if(id===3)info.model=result?.data?.find(m=>m.isDefault)?.model||null
        seen.add(id)
        if(seen.size===3)finish()
      }
    })
    send('initialize',{clientInfo:{name:'tribody',title:'TriBody',version:'1.0'}},1)
  })
}
module.exports=identify
