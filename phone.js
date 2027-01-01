const fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const https=require('node:https'),http=require('node:http'),crypto=require('node:crypto')
const cp=require('node:child_process')
const {createInterface}=require('node:readline')
const home=path.join(__dirname,'data','mobile')
const tool=path.join(__dirname,'bin','TribodyBridge.exe')
const tokenHash=s=>crypto.createHash('sha256').update(s).digest('hex')
const privateIP=ip=>/^10\.|^192\.168\.|^172\.(1[6-9]|2\d|3[01])\./.test(ip)
const num=ip=>ip.split('.').reduce((a,b)=>(a<<8)+Number(b),0)
const local=(net,ip)=>privateIP(ip)&&((num(ip)&num(net.netmask))===(num(net.address)&num(net.netmask)))
function interfaces(){
  return Object.entries(os.networkInterfaces()).flatMap(([name,rows])=>rows.filter(r=>!r.internal&&r.family==='IPv4'&&privateIP(r.address)&&r.netmask!=='0.0.0.0').map(r=>({name,address:r.address,netmask:r.netmask})))
    .sort((a,b)=>Number(/wlan|wi-fi|无线/i.test(b.name))-Number(/wlan|wi-fi|无线/i.test(a.name)))
}
function certificate(ip){
  const keyPath=path.join(home,'lan.key'),certPath=path.join(home,'lan.crt')
  let cert
  try{cert=new crypto.X509Certificate(fs.readFileSync(certPath))}catch{}
  if(!cert?.checkIP(ip)||Date.parse(cert.validTo)<Date.now()+86400000){
    const py=path.join(os.homedir(),'.cache/codex-runtimes/codex-primary-runtime/dependencies/python/python.exe')
    const out=cp.spawnSync(py,['-I',path.join(__dirname,'lan-cert.py'),ip],{timeout:12000,windowsHide:true})
    if(out.status!==0)throw Error('无法创建本机 HTTPS 证书')
    cert=new crypto.X509Certificate(fs.readFileSync(certPath))
  }
  return {cert:cert.toString(),key:fs.readFileSync(keyPath),fingerprint:cert.fingerprint256,minVersion:'TLSv1.2'}
}
function qr(url){
  if(!url)return null
  const out=cp.spawnSync(tool,['qr'],{input:url,windowsHide:true,timeout:4000})
  return out.status===0?'data:image/png;base64,'+out.stdout.toString('base64'):null
}
function listen(server,port,ip){
  return new Promise((resolve,reject)=>{
    const fail=()=>reject(Error('监听失败，请检查本机地址或端口是否占用'))
    server.once('error',fail)
    server.listen(port,ip,()=>{server.off('error',fail);resolve(server.address().port)})
  })
}
function createPhone(db,handler,port){
  db.exec('CREATE TABLE IF NOT EXISTS phone_sessions(digest TEXT PRIMARY KEY,channel TEXT,expires INTEGER); CREATE TABLE IF NOT EXISTS phone_flags(channel TEXT PRIMARY KEY,value TEXT)')
  const flags=db.prepare('INSERT OR REPLACE INTO phone_flags VALUES(?,?)')
  const channels={funnel:{},cloud:{},lan:{},remote:{}}
  const pairHits={funnel:[],cloud:[],lan:[],remote:[]}
  const clear=channel=>db.prepare('DELETE FROM phone_sessions WHERE channel=?').run(channel)
  const expire=()=>db.prepare('DELETE FROM phone_sessions WHERE expires<=?').run(Date.now())
  function stop(channel,revoke=true){
    const c=channels[channel]
    channels[channel]={}
    c.listener?.close()
    c.listener?.closeAllConnections()
    if(c.child){
      clearTimeout(c.timer)
      if(channel==='cloud')c.child.kill()
      else c.child.stdin.end()
      setTimeout(()=>{if(c.child.exitCode===null)c.child.kill()},3500).unref()
    }
    if(revoke){clear(channel);flags.run(channel,'')}
  }
  async function startLan(address){
    const net=interfaces().find(r=>r.address===address)
    if(!net)throw Error('Wi-Fi 地址已变化，请重新选择网卡')
    const options=certificate(address)
    const c=channels.lan
    c.host=address+':'+port
    c.fingerprint=options.fingerprint
    c.listener=https.createServer(options,(req,res)=>{
      if(!local(net,req.socket.remoteAddress)||channels.lan!==c)return res.writeHead(403).end()
      handler(req,res,'lan')
    })
    c.listener.headersTimeout=12000
    c.listener.requestTimeout=120000
    await listen(c.listener,port,address)
    c.url='https://'+c.host+'/'
    c.image=qr(c.url)
    flags.run('lan',address)
  }
  async function startBridge(channel){
    const isFunnel=channel==='funnel'
    const other=isFunnel?'remote':'funnel'
    // funnel and remote share the same tailnet state dir and tribody.<tailnet>.ts.net identity
    if(channels[other].listener?.listening||channels[other].busy||channels[other].child){
      stop(other,false)
      flags.run(other,'')
    }
    const c=channels[channel]
    c.listener=http.createServer((req,res)=>{
      if(channels[channel]!==c||!c.host)return res.writeHead(403).end()
      handler(req,res,channel)
    })
    c.listener.headersTimeout=12000
    c.listener.requestTimeout=120000
    c.listener.maxConnections=64
    const bound=await listen(c.listener,0,'127.0.0.1')
    const dir=path.join(home,'tailnet')
    fs.mkdirSync(dir,{recursive:true})
    const env={...process.env}
    for(const k of Object.keys(env))if(/^TS_|^TSNET_|^CODEX_|API_KEY|TOKEN|PASSWORD|SECRET/i.test(k))delete env[k]
    const args=isFunnel?[String(bound),dir,'funnel']:[String(bound),dir]
    const p=cp.spawn(tool,args,{windowsHide:true,env,stdio:['pipe','pipe','ignore']})
    c.child=p
    p.stdin.on('error',()=>{})
    p.on('error',()=>{c.error=isFunnel?'固定公网组件启动失败':'私网组件启动失败'})
    p.on('close',()=>{
      c.listener.close();c.listener.closeAllConnections()
      if(channels[channel]!==c)return
      c.error=c.error||(isFunnel?'固定公网连接已结束，请重新连接':'私网连接已结束，请重新连接')
      c.host=c.url=c.image=c.login=null
      c.pin=null
    })
    createInterface({input:p.stdout}).on('line',line=>{
      if(channels[channel]!==c)return
      let msg
      try{msg=JSON.parse(line)}catch{return}
      if(msg.login&&/^https:\/\/(login|controlplane)\.tailscale\.com\/[^\s]+$/.test(msg.login))c.login=msg.login
      if(msg.host&&/^[a-z0-9.-]+\.ts\.net$/i.test(msg.host)){
        c.login=null;c.host=msg.host;c.url='https://'+c.host+'/'
        c.image=qr(c.url)
        flags.run(channel,'on')
      }
      if(msg.error){
        if(msg.error==='cert')c.error='请在 Tailscale 控制台 DNS 中开启 MagicDNS 和 HTTPS Certificates，再重新连接。'
        else if(msg.error==='funnel_acl')c.error='请在 Tailscale 控制台 ACL 的 nodeAttrs 中为 autogroup:member 添加 "funnel" 权限，再重新连接。'
        else c.error=(isFunnel?'固定公网未连通':'私网未连通')+'，请检查网络和授权后重连。'
      }
    })
  }
  async function start(channel,address){
    if(channels[channel].busy)throw Error('正在启动')
    stop(channel,false)
    const c=channels[channel]
    c.busy=true
    try{
      if(channel==='cloud')await require('./quick').startQuick(c,{handler,listen,qr,active:()=>channels.cloud===c,clear:()=>clear('cloud')})
      else if(channel==='lan')await startLan(address)
      else await startBridge(channel)
    }catch(e){
      c.listener?.close()
      c.error=e.message
    }finally{c.busy=false}
  }
  function status(){
    expire()
    const data={networks:interfaces()}
    for(const [channel,c] of Object.entries(channels)){
      if(c.pin?.expires<=Date.now())c.pin=null
      data[channel]={url:c.url,image:c.image,login:c.login,error:c.error,pin:c.pin?{code:c.pin.code,expires:c.pin.expires}:null,
        fingerprint:c.fingerprint,enabled:Boolean(c.listener?.listening||c.busy),paired:db.prepare('SELECT COUNT(*) AS n FROM phone_sessions WHERE channel=?').get(channel).n}
    }
    return data
  }
  async function admin({action,channel,address}){
    if(action==='status')return status()
    if(!['funnel','lan','remote','cloud'].includes(channel))throw Error('未知连接方式')
    const c=channels[channel]
    if(action==='start')await start(channel,address)
    else if(action==='stop')stop(channel)
    else if(action==='revoke'){clear(channel);c.pin=null}
    else if(action==='pin'){
      if(!c.url||!c.listener.listening)throw Error('请先开启手机入口')
      c.pin={code:crypto.randomInt(0,100000000).toString().padStart(8,'0'),expires:Date.now()+300000,tries:5}
    }else throw Error('未知操作')
    return status()
  }
  async function authorize(req,res,channel,reply){
    const c=channels[channel],route=req.url.split('?')[0]
    const deny=(code,error)=>{reply({error},code);return false}
    if(!c.host||!c.url||req.headers.host!==c.host)return deny(403,'地址无效')
    if(req.headers.origin&&req.headers.origin!=='https://'+c.host)return deny(403,'来源不匹配')
    if(req.method==='POST'&&(req.headers.origin!=='https://'+c.host||req.headers['x-tribody']!=='1'||req.headers['content-type']!=='application/json'))return deny(403,'请求来源无效')
    if(req.headers['sec-fetch-site']==='cross-site'&&route.startsWith('/api/'))return deny(403,'跨站请求已拒绝')
    if(req.method==='POST'&&route==='/api/pair'){
      const now=Date.now()
      const hits=(pairHits[channel]||[]).filter(t=>now-t<30000)
      if(hits.length>=10)return deny(429,'尝试过于频繁，请 30 秒后再试')
      hits.push(now)
      pairHits[channel]=hits
      let body=''
      for await(const chunk of req){body+=chunk;if(body.length>128)return deny(413,'请求过大')}
      const pin=c.pin
      if(!pin||pin.expires<=now||pin.tries<=0)return deny(401,'请在电脑生成新的配对码')
      const {code}=JSON.parse(body)
      if(typeof code!=='string'||!/^\d{8}$/.test(code)||!crypto.timingSafeEqual(Buffer.from(pin.code),Buffer.from(String(code)))){
        if(--pin.tries===0)c.pin=null
        return deny(401,'配对码错误或已失效')
      }
      if(c!==channels[channel])return deny(403,'已关闭')
      c.pin=null
      pairHits[channel]=[]
      const session=crypto.randomBytes(32).toString('hex')
      const seconds=channel==='cloud'?86400:channel==='funnel'?7*86400:30*86400
      db.prepare('INSERT INTO phone_sessions VALUES (?,?,?)').run(tokenHash(session),channel,now+seconds*1000)
      res.setHeader('Set-Cookie','__Host-tribody='+session+'; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age='+seconds)
      reply({ok:true})
      return false
    }
    if(req.method==='GET'&&['/manifest.webmanifest','/icon-192.png','/icon-512.png','/pair.js','/mobile.css','/sw.js','/favicon.ico'].includes(route))return true
    const key=(req.headers.cookie||'').match(/(?:^|;\s*)__Host-tribody=([0-9a-f]{64})(?:;|$)/)?.[1]
    if(!key||!db.prepare('SELECT 1 FROM phone_sessions WHERE digest=? AND channel=? AND expires>?').get(tokenHash(key),channel,Date.now())){
      if(req.method==='GET'&&(route==='/'||route==='/index.html')){
        res.setHeader('Cache-Control','no-store')
        res.setHeader('Content-Type','text/html; charset=utf-8');res.end(fs.readFileSync(path.join(__dirname,'public/pair.html')));return false
      }
      return deny(401,'请在电脑端重新配对')
    }
    if(route==='/api/session'&&req.method==='GET'){
      reply({paired:true,channel})
      return false
    }
    if(route==='/api/unpair'&&req.method==='POST'){
      db.prepare('DELETE FROM phone_sessions WHERE digest=?').run(tokenHash(key))
      res.setHeader('Set-Cookie','__Host-tribody=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0')
      reply({ok:true});return false
    }
    if(route.startsWith('/api/phone')||route.startsWith('/api/projects/')||route==='/api/rules'&&req.method!=='GET')return deny(403,'仅限电脑端管理')
    return true
  }
  function restore(){
    const saved=Object.fromEntries(db.prepare('SELECT channel,value FROM phone_flags').all().map(r=>[r.channel,r.value]))
    if(saved.lan)start('lan',saved.lan)
    // Prefer funnel over private remote if both flags somehow exist
    if(saved.funnel)start('funnel','on')
    else if(saved.remote)start('remote','on')
  }
  return {authorize,admin,restore,close:()=>{stop('cloud');stop('lan',false);stop('remote',false);stop('funnel',false)}}
}
module.exports={createPhone,interfaces,local,qr,certificate}
