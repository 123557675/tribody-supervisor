const {stageCount}=require('./dispatch')
const fs=require('node:fs'), path=require('node:path'),os=require('node:os')
const {spawn}=require('node:child_process')
const {randomUUID}=require('node:crypto')
const py=path.join(os.homedir(),'.cache/codex-runtimes/codex-primary-runtime/dependencies/python/python.exe')
const formats=/\.(pdf|docx|xlsx|txt|md|csv|png|jpe?g|bmp|tiff?|webp)$/i
const skip=/^(?:\.|~\$|node_modules$|__pycache__$|dist$|build$|cache$|\$)/i
const projects=[
 ['zheng-original','郑家庄 · 原始资料','E:\\大荔县郑家庄地裂缝发育特征与成因分析'],
 ['zheng-paper','郑家庄 · 论文工作区','E:\\郑家庄地裂缝论文_工程地质学报工作区'],
 ['xian-review','西安地裂缝 · 英文综述','E:\\【西安地裂缝英文综述】文献库与引用清单'],
 ['xian-water','西安地下水位沉降',path.join(os.homedir(),'Desktop','西安地下水位沉降')],
 ['monitor','地下水位监测','E:\\地下水位监测']
].map(([id,name,root])=>({id,name,root}))
const max=64*1024*1024
function worker(kind,input){
  return new Promise((resolve,reject)=>{
    const p=spawn(py,['-I','-X','utf8',path.join(__dirname,'papers.py'),kind],{windowsHide:true})
    let data=[],size=0,err='',failure
    const stop=message=>{failure=message;p.kill()}
    const timer=setTimeout(()=>stop('文件处理超时，请缩小范围'),160000)
    p.on('error',()=>{failure='无法启动本机 Python 文档引擎'})
    p.stdout.on('data',buf=>{size+=buf.length;if(size>max)stop('生成文件过大');else data.push(buf)})
    p.stderr.setEncoding('utf8').on('data',s=>{err=(err+s).slice(-500)})
    p.stdin.on('error',()=>{})
    p.on('close',code=>{
      clearTimeout(timer)
      if(code||failure)return reject(Error(failure||err.trim()||'文件处理失败'))
      const buf=Buffer.concat(data)
      try{resolve(kind==='read'?JSON.parse(buf.toString('utf8')):buf)}catch{reject(Error('提取结果异常'))}
    })
    p.stdin.end(JSON.stringify(input))
  })
}
function init(db){
  db.exec('CREATE TABLE IF NOT EXISTS libraries(id TEXT PRIMARY KEY,name TEXT,root TEXT)')
  const custom=()=>db.prepare('SELECT * FROM libraries ORDER BY name').all()
  const all=()=>projects.concat(custom())
  function get(id){
    const project=all().find(p=>p.id===id)
    if(!project)throw Error('项目不存在')
    return project
  }
  function register(b){
    if(typeof b.root!=='string'||!/^[a-z]:[\\/]/i.test(b.root)||b.root.includes('..')||b.root.slice(2).includes(':'))throw Error('请指定本机项目目录的绝对路径')
    const root=fs.realpathSync.native(b.root)
    const forbidden=/^[A-Z]:\\(?:Windows|Program Files(?: \(x86\))?|ProgramData|Recovery)(?:\\|$)|^[A-Z]:\\Users(?:\\[^\\]+)?$|\\AppData(?:\\|$)/i
    if(!/^[a-z]:\\/i.test(root)||root.length<=3||root.split('\\').some(n=>skip.test(n))||forbidden.test(root)||root===os.homedir()||!fs.statSync(root).isDirectory())throw Error('请指定具体的科研资料子目录')
    const found=all().find(p=>p.root.toLowerCase()===root.toLowerCase())
    if(found)return found
    const item={id:randomUUID(),name:path.basename(root),root}
    db.prepare('INSERT INTO libraries VALUES(?,?,?)').run(item.id,item.name,item.root)
    return item
  }
  async function list(id){
    const {root}=get(id),files=[],todo=[root]
    let skipped=0,dirs=0
    while(todo.length&&files.length<5000&&dirs++<1800){
      const dir=todo.pop()
      const entries=await fs.promises.readdir(dir,{withFileTypes:true}).catch(()=>{skipped++;return []})
      for(const entry of entries){
        if(skip.test(entry.name)||entry.isSymbolicLink())continue
        const file=path.join(dir,entry.name)
        if(entry.isDirectory())todo.push(file)
        if(entry.isFile()&&formats.test(entry.name)){
          files.push(path.relative(root,file))
          if(files.length===5000)break
        }
      }
    }
    return {files:files.sort((a,b)=>a.localeCompare(b,'zh-CN')),limited:!!todo.length||files.length===5000,skipped}
  }
  async function read(b){
    const start=b.start??1,end=b.end??1048576
    if(![start,end].every(n=>Number.isInteger(n)&&n>=1&&n<=1048576)||end<start)throw Error('起止范围不正确')
    const name=b.name
    if(typeof name!=='string'||!formats.test(name)||name.split(/[\\/]/).some(n=>!n||skip.test(n)||n.includes(':')||/[ .]$/.test(n)))throw Error('不支持的文件类型或路径')
    const input={name,start,end,forceOCR:b.forceOCR===true,sheet:typeof b.sheet==='string'?b.sheet.trim():''}
    if(b.project){
      const root=fs.realpathSync.native(get(b.project).root)
      const file=fs.realpathSync.native(path.resolve(root,name))
      const rel=path.relative(root,file)
      if(!rel||rel.startsWith('..')||path.isAbsolute(rel)||!formats.test(file)||rel.split('\\').some(n=>skip.test(n)))throw Error('文件超出所选目录')
      const stat=fs.statSync(file)
      if(!stat.isFile()||stat.size>max)throw Error('仅支持 64 MB 以内的普通文件')
      input.path=file
    }else{
      if(typeof b.data!=='string'||b.data.length>Math.ceil(max/3)*4)throw Error('请选择 64 MB 以内的文件')
      input.data=b.data
    }
    return worker('read',input)
  }
  return {all,custom,get,register,list,read,remove:id=>db.prepare('DELETE FROM libraries WHERE id=?').run(id)}
}
const exportRoot=path.join(__dirname,'data','exports')
async function render(task,format){
  if(!['docx','xlsx'].includes(format)||!['done','review','rejected'].includes(task.status)||task.step!==stageCount(task))throw Error('任务尚未完成审核')
  const safe=structuredClone(task)
  const bytes=await worker(format,safe)
  const filename='TriBody-'+safe.id+'-R'+(safe.round||1)+'-'+safe.status+'.'+format
  if(safe.status==='done'){
    fs.mkdirSync(exportRoot,{recursive:true})
    const full=path.join(exportRoot,filename)
    if(!fs.existsSync(full)){
      const tmp=full+'.'+randomUUID()+'.tmp'
      fs.writeFileSync(tmp,bytes,{flag:'wx'})
      fs.renameSync(tmp,full)
    }
  }
  return {filename,bytes}
}
module.exports={init,render,worker}
