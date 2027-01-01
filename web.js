const {spawn}=require('node:child_process')
const {randomBytes}=require('node:crypto')
const {createInterface}=require('node:readline')
const {join}=require('node:path')
const file=join(__dirname,'bin','GeminiWindow.exe')

let probing
async function run(signal,prepare,onSend,beforeSend){
  if(probing)await probing
  signal.throwIfAborted()
  return new Promise((resolve,reject)=>{
    const child=spawn(file,[],{windowsHide:true,stdio:['pipe','pipe','ignore']})
    const marker=randomBytes(6).toString('hex').toUpperCase()
    let settled=false,prepared=false,sent=false
    const stop=()=>finish(Error('网页交接已停止'))
    const timer=setTimeout(()=>finish(Error('网页交接超时')),210000)
    function finish(err,result){
      if(settled)return
      settled=true
      signal.removeEventListener('abort',stop)
      clearTimeout(timer)
      if(err){child.kill();reject(err)}
      else resolve(result)
    }
    signal.addEventListener('abort',stop,{once:true})
    child.stdin.on('error',()=>finish(Error('网页进程未接收任务')))
    child.on('error',()=>finish(Error('无法启动网页助手')))
    child.on('close',()=>finish(Error('网页助手退出，未收到完整回复')))
    createInterface({input:child.stdout}).on('line',line=>{
      if(settled||!line.startsWith('{'))return
      try{
        const data=JSON.parse(line)
        if(data.error)throw Error(data.error)
        if(data.tier&&!prepared){
          prepared=true
          const input=prepare(data.tier,data.model)
          const prompt='输出纯文本。为便于程序核对，第一行写 BEGIN 紧接编号 '+marker+'，最后一行写 END 紧接同一编号，两处都不要空格。中间只放稿件，不要附问句。任务数据：'+input.replace(/\r?\n/g,' ')
          if(prompt.length>18000)throw Error('网页交接限 18000 字符（含材料、规则、规划），请拆分任务')
          // Save before the helper can press Send, including a crash before its acknowledgement.
          beforeSend?.()
          child.stdin.end(JSON.stringify({...data,prompt,marker})+'\n')
        }else if(data.sending&&prepared){sent=true;onSend()}
        else if(sent&&data.text&&/^https:\/\/gemini\.google\.com\/app\/[\w-]+$/.test(data.session)){
          finish(null,{text:data.text,session:data.session})
        }
      }catch(e){finish(e)}
    })
  })
}
function usage(){
  if(!probing)probing=new Promise(resolve=>{
    const proc=spawn(file,['--usage'],{windowsHide:true,stdio:['ignore','pipe','ignore']})
    let result=null
    const timer=setTimeout(()=>{proc.kill();resolve(null)},50000)
    proc.on('error',()=>resolve(null))
    proc.on('close',()=>{clearTimeout(timer);resolve(result)})
    createInterface({input:proc.stdout}).on('line',line=>{
      if(!line.startsWith('{'))return
      try{
        const data=JSON.parse(line)
        const at=Date.now()
        const windows=require('./usage').readWebRows(data.rows,at)
        if(windows.length)result={at,windows,tier:data.tier}
      }catch{}
    })
  }).finally(()=>{probing=null})
  return probing
}
module.exports={file,run,usage}
