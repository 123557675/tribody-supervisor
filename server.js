const fs=require('node:fs'),http=require('node:http')
const {DatabaseSync}=require('node:sqlite')
const {identify,providers,quota}=require('./providers')
const {Queue,field}=require('./queue')
process.chdir(__dirname)
const port=Number(process.argv[2]||8770)
const hosts=['127.0.0.1:'+port,'localhost:'+port]
fs.mkdirSync('data',{recursive:true})
const db=new DatabaseSync('data/tasks.sqlite')
db.exec('PRAGMA locking_mode=EXCLUSIVE; CREATE TABLE IF NOT EXISTS tasks(id TEXT PRIMARY KEY,body TEXT); BEGIN EXCLUSIVE; COMMIT;')
const put=db.prepare('INSERT OR REPLACE INTO tasks VALUES (?,?)')
const tasks=db.prepare('SELECT body FROM tasks').all().map(r=>JSON.parse(r.body)).sort((a,b)=>b.created-a.created)
const queue=new Queue(tasks,providers,t=>put.run(t.id,JSON.stringify(t)),require('./web'))
const {defaults,validate}=require('./settings')
db.exec('CREATE TABLE IF NOT EXISTS preferences(id INTEGER PRIMARY KEY,body TEXT)')
const saved=db.prepare('SELECT body FROM preferences WHERE id=1').get()
let preferences=saved?validate(JSON.parse(saved.body),providers):defaults
let codexInfo={model:null,tier:null}
const research=require('./research')
const library=research.init(db)
async function autoExport(t){
  if(!t.research?.formats?.length)return
  t.exports={}
  for(const fmt of t.research.formats){
    try{t.exports[fmt]=(await research.render(t,fmt)).filename}
    catch(e){t.exports[fmt]='导出失败，详情页可重试'}
    queue.save(t)
  }
}
const rules='agents.rules.md'
const assets={'/task-route.js':'task-route.js','/':'index.html','/index.html':'index.html','/app.js':'app.js','/live.js':'live.js','/preferences.js':'preferences.js','/meters.js':'meters.js','/research.js':'research.js','/research.css':'research.css','/styles.css':'styles.css'}
for(const file of ['mobile.js','mobile.css','pair.js','sw.js','manifest.webmanifest','icon-192.png','icon-512.png'])assets['/'+file]=file
const mime={png:'image/png',webmanifest:'application/manifest+json',html:'text/html',js:'text/javascript',css:'text/css'}
let checking=false,quotaError='',codexUsage=null,webUsage=null,checkingWeb=false
let lastRead=0,needWeb=false
async function refresh(includeWeb=false){
  if(includeWeb&&!checkingWeb){
    if(queue.active)needWeb=true
    else{
      checkingWeb=true
      needWeb=false
      require('./web').usage().then(data=>{webUsage=data}).catch(()=>{webUsage=null}).finally(()=>{checkingWeb=false})
    }
  }
  if(checking)return
  checking=true
  lastRead=Date.now()
  await Promise.all([
    identify().then(({model,tier,limits,at})=>{
      codexInfo={model,tier}
      codexUsage=limits?.length?{windows:limits,at}:null
    }).catch(()=>{codexUsage=null}),
    quota(new AbortController().signal).then(q=>{queue.quota=q;quotaError=''}).catch(()=>{quotaError='无法查询额度';queue.quota=null})
  ])
  checking=false
}
queue.onIdle=t=>{
  if(t.attempts.some(a=>a.called))refresh(needWeb||t.attempts.some(a=>a.called&&a.model.startsWith('Gemini Web')))
  else if(needWeb)refresh(true)
}
const {activity}=require('./usage')
const server=http.createServer((req,res)=>handle(req,res,null))
const phone=require('./phone').createPhone(db,handle,port+1)
async function handle(req,res,channel){
  res.setHeader('Referrer-Policy','no-referrer')
  res.setHeader('Cache-Control','no-store')
  res.setHeader('X-Frame-Options','DENY')
  res.setHeader('X-Content-Type-Options','nosniff')
  res.setHeader('Content-Security-Policy',"default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'")
  const reply=(data,code=200)=>{
    res.writeHead(code,{'content-type':'application/json; charset=utf-8'})
    res.end(JSON.stringify(data))
  }
  const route=req.url.split('?')[0],host=req.headers.host
  if(!channel&&(!hosts.includes(host)||req.headers.origin&&req.headers.origin!=='http://'+host||req.headers['sec-fetch-site']==='cross-site'&&route.startsWith('/api/')))return reply({},403)
  try{
    if(channel&&!await phone.authorize(req,res,channel,reply))return
    if((channel==='cloud'||channel==='funnel')&&route==='/api/phone')return reply({},403)
    if(req.method==='GET'){
      if(route==='/favicon.ico'){res.writeHead(204);return res.end()}
      if(Object.hasOwn(assets,route)){
        const name=assets[route]
        res.setHeader('content-type',mime[name.split('.').pop()]+'; charset=utf-8')
        return res.end(fs.readFileSync('public/'+name))
      }
      if(route==='/api/projects')return reply(channel?library.all().map(({id,name})=>({id,name})):library.all())
      if(route==='/api/preferences')return reply(preferences)
      if(route==='/api/rules')return reply({content:fs.readFileSync(rules,'utf8')})
      if(route==='/api/status'){
        const tools={}
        for(const [id,p] of Object.entries(providers))tools[id]={installed:fs.existsSync(p.file),path:p.file,label:p.label}
        tools.gemini=tools['gemini-helium-low']
        tools.node={installed:true,path:process.execPath}
        if(channel)for(const tool of Object.values(tools))delete tool.path
        return reply({tools,port,channel,lanIp:'127.0.0.1',writers:Object.keys(providers),weights:require("./routing").weights,tiers:require("./routing").tiers})
      }
      if(route==='/api/state'&&Date.now()-lastRead>300000&&!queue.active)refresh()
      if(route==='/api/state')return reply({activity:activity(queue.active),codexUsage,webUsage,checkingWeb,preferences,codexInfo,tasks:tasks.map(({source,rules,outputs,history,handoff,operations,submission,preferences:p,...t})=>({...t,mode:p?.mode||'auto',owners:p?.owners,short:t.id.slice(0,8)})),quota:queue.quota,checking,quotaError})
      if(route.startsWith('/api/task/')){
        const t=tasks.find(t=>t.id===route.slice(10))
        if(!t)return reply({},404)
        const {submission,operations,...detail}=t
        return reply(detail)
      }
    }else if(req.method==='POST'){
      if(req.headers['content-type']!=='application/json'||req.headers['x-tribody']!=='1')return reply({},403)
      const isPublic=channel==='cloud'||channel==='funnel'
      const limit=route==='/api/extract'?(isPublic?512000:91000000):400000
      let body=''
      req.setEncoding('utf8')
      for await(const part of req){body+=part;if(body.length>limit)return reply({},413)}
      const b=JSON.parse(body)
      if(route==='/api/phone'&&!channel){
        if(req.headers.origin!=='http://'+host)return reply({error:'请从电脑监工台操作'},403)
        return reply(await phone.admin(b))
      }
      if(route==='/api/projects/add')return reply(library.register(b))
      if(route==='/api/projects/remove'){library.remove(b.id);return reply({ok:true})}
      if(route==='/api/files')return reply(await library.list(b.id))
      if(route==='/api/extract')return reply(await library.read(b))
      if(route==='/api/export'){
        const task=tasks.find(t=>t.id===b.id)
        if(!task)return reply({},404)
        const {filename,bytes}=await research.render(task,b.format)
        res.writeHead(200,{'content-type':'application/octet-stream','content-disposition':'attachment; filename="'+filename+'"'})
        return res.end(bytes)
      }
      if(route==='/api/preferences'){
        const next=validate(b,providers)
        db.prepare('INSERT OR REPLACE INTO preferences VALUES (1,?)').run(JSON.stringify(next))
        preferences=next
        return reply(preferences)
      }
      if(route==='/api/exec'){
        return reply(queue.submit(b,()=>{
          const settings={...preferences}
          const input={writer:settings.writer,webFallback:settings.webFallback,cliTier:settings.cliTier,...b}
          input.projectName=b.project?library.get(b.project).name:''
          if(settings.mode==='manual'&&input.writer==='codex')input.writer=settings.writer
          return [input,fs.readFileSync(rules,'utf8'),settings,codexInfo]
        }))
      }
      if(route==='/api/action'){
        if(['retry','revise','approve','reject'].includes(b.action)&&(!b.requestId||!Number.isInteger(b.expectedVersion)))
          return reply({error:'页面版本过旧，请刷新并核对当前阶段'},409)
        if(queue.action(b)?.reused)return reply({ok:true,reused:true})
        if(b.action==='approve'){
          const t=tasks.find(x=>x.id===b.id)
          await autoExport(t)
          return reply({ok:true,exports:t.exports})
        }
      }
      else if(route==='/api/quota')refresh(true)
      else if(route==='/api/rules'){
        fs.writeFileSync(rules+'.tmp',field(b.content,8000))
        fs.renameSync(rules+'.tmp',rules)
      }else return reply({},404)
      return reply({ok:true})
    }
    reply({},404)
  }catch(e){reply({error:e instanceof SyntaxError?'JSON 格式错误':e.message},e.statusCode===409?409:400)}
}
server.listen(port,'127.0.0.1',()=>{
  console.log('http://'+hosts[0])
  phone.restore()
  refresh(true)
  if(process.argv.includes('--open'))require('node:child_process').spawn('explorer.exe',['http://'+hosts[0]],{windowsHide:true}).unref()
})
process.on('SIGINT',()=>{phone.close();queue.controller?.abort();server.close();process.exit()})
