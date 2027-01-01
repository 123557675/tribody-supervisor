// Keep Quick Tunnel separate from the unauthenticated desktop server.
const {spawn}=require('node:child_process')
const {createInterface}=require('node:readline')
const http=require('node:http'),path=require('node:path'),fs=require('node:fs')
function parseHost(line){
  return line.match(/https:\/\/([a-z0-9][a-z0-9-]{1,61}\.trycloudflare\.com)(?=[\s|/]|$)/i)?.[1]?.toLowerCase()
}
function startQuick(c,{handler,listen,qr,active,clear}){
  return (async()=>{
    const exe=path.join(__dirname,'bin','cloudflared.exe')
    if(!fs.existsSync(exe))throw Error('缺少 Cloudflare 组件')
    clear()
    c.listener=http.createServer((req,res)=>{
      if(!active()||!c.url||req.headers.host!==c.host||req.headers['x-forwarded-proto']!=='https'||!req.url.startsWith('/')||req.url.startsWith('//')){
        res.writeHead(403,{'cache-control':'no-store'});res.end();return
      }
      handler(req,res,'cloud')
    })
    c.listener.headersTimeout=10000
    c.listener.requestTimeout=90000
    c.listener.maxConnections=48
    const port=await listen(c.listener,0,'127.0.0.1')
    if(!active()){c.listener.close();return}
    const env={}
    for(const key of ['SystemRoot','WINDIR','TEMP','TMP','USERPROFILE','LOCALAPPDATA','APPDATA','PATH','ProgramData','PROCESSOR_ARCHITECTURE'])if(process.env[key])env[key]=process.env[key]
    const child=c.child=spawn(exe,['tunnel','--no-autoupdate','--protocol','http2','--metrics','127.0.0.1:0','--url','http://127.0.0.1:'+port],{windowsHide:true,env,stdio:['ignore','pipe','pipe']})
    let host,connected=false
    function fail(text){
      clearTimeout(c.timer)
      c.listener.close()
      c.listener.closeAllConnections()
      if(!active())return
      clear()
      c.host=c.pin=c.url=c.image=null
      c.error=c.error||text
      if(child.exitCode===null)child.kill()
    }
    c.timer=setTimeout(()=>fail('连接超时，请检查电脑网络，再点重新连接。'),75000)
    child.on('error',()=>fail('Cloudflare 组件无法启动'))
    child.on('close',()=>fail('临时隧道已断开，请重连并重新扫码。'))
    for(const input of [child.stdout,child.stderr]){
      createInterface({input}).on('line',line=>{
        if(!active()||c.error||c.url)return
        host=host||parseHost(line)
        if(/Registered tunnel connection/i.test(line))connected=true
        if(host&&connected){
          clearTimeout(c.timer)
          c.host=host
          c.url='https://'+host+'/'
          c.image=qr(c.url)
        }
      })
    }
  })()
}
module.exports={startQuick,parseHost}
