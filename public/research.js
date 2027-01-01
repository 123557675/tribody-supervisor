window.researchDesk=function({$,one,h,api,toast,modal,detail,state}){
  const templates={
    '文字润色':'润色这段文字，保留原意。',
    '短文总结':'总结这篇短文。',
    '格式整理':'整理以下文本的格式。',
    '文献精读':'围绕研究问题筛选材料，按 DOI 或题名去重。逐篇提取研究对象、方法、数据、结论和局限，列出“论断 | 证据 | 文件及页码或图表号 | 适用边界”表格。只有摘要时明确标注，不能推测全文。',
    '论文撰写':'根据所给材料撰写可用于工程地质学术论文的正文。区分实测、模拟与推断，保留单位和证据限制。正文之后逐条给出来源定位和待核实问题。',
    '英文润色':'对所给英文稿件做学术润色，保留数据、引文和不确定性。先给完整英文修订稿，再用中文表格列出原句、修改句和理由。',
    '引用核查':'对照所给原稿和文献材料，逐句核对引用。按“原句 | 来源定位 | 支持程度 | 建议改写”给出表格。无全文证据时标为待核实，不得编造 DOI、页码或引用。',
    '模拟审稿':'从创新性、研究方法、数据一致性、证据边界和图文关系审稿。分重大、一般及文字问题，给出稿件位置、问题依据和可执行修改意见。未提供的图表不得声称已核查。',
    '数据核对':'核对各来源的数值、单位、时间、空间位置和样本口径，列出“指标 | 来源定位 | 差异 | 处理建议”。无法判断时保留不同来源，不将推断当作观测。',
    '综述整合':'按研究问题归纳观点，按 DOI 或题名去重，区分现场观测与模拟。给出连贯综述、逐句证据表、不同研究的冲突和证据缺口。'
  }
  const type=/\.(pdf|docx|xlsx|txt|md|csv|png|jpe?g|bmp|tiff?|webp)$/i
  const box=one('#modalBackdrop .modal-body')
  one('#modalBackdrop h3').textContent='新建科研任务'
  one('#modalBackdrop .modal').classList.add('research-modal')
  box.innerHTML=`<div class="research-input">
    <div class="r-heading"><b>01　项目与材料</b><span class="mini-note">本机提取 · 只发送预览区文字</span></div>
    <div class="r-inline"><select id="project" aria-label="选择项目"><option value="">独立任务 · 本地文件</option></select>
      <button id="addLib" class="act-btn">添加目录</button><button id="removeLib" class="act-btn" hidden>移除</button></div>
    <div id="addArea" hidden><div class="r-inline"><input id="dirPath" placeholder="输入本机科研目录的绝对路径"><button class="act-btn" id="registerDir">加入列表</button></div></div>
    <div id="libraryBox">
      <div class="r-inline"><input id="filterFiles" type="search" placeholder="按文件名或子目录筛选"><button class="act-btn" id="pickFiles">选文件</button><button class="act-btn" id="pickFolder">选文件夹</button></div>
      <input id="localFiles" type="file" multiple hidden accept=".pdf,.docx,.xlsx,.txt,.md,.csv,.jpg,.jpeg,.png,.tif,.tiff,.bmp,.webp">
      <input id="localFolder" type="file" webkitdirectory multiple hidden>
      <div class="r-line"><span id="fileCount" class="mini-note"></span><button class="r-link" id="chooseAll">选中筛选结果</button><button class="r-link" id="clearAll">清空选择</button></div>
      <div id="paperList"></div>
      <div class="r-line r-range"><span>范围</span><input id="rFrom" type="number" min="1" placeholder="起" aria-label="起始页段行">–<input id="rTo" type="number" min="1" placeholder="止" aria-label="结束页段行"><input id="sheet" placeholder="工作表名（可选）" aria-label="工作表名"></div>
      <div class="r-line"><label class="field-check"><input id="forceOCR" type="checkbox">PDF 强制 OCR</label><button class="btn-ghost" id="readFiles">提取到预览</button></div>
      <div class="mini-note">范围留空读取全部。PDF 按页、Word 按段落和表格块、Excel 按行。图片只识别文字。</div>
      <div id="readState" role="status"></div>
    </div>
    <label class="field">材料预览 · 可粘贴或编辑<textarea id="source" rows="6" placeholder="核对文件名、页码、数字与单位。原始文件不会上传。"></textarea></label>
    <div class="r-line"><span class="mini-note" id="lengthHint"></span><button class="r-link" id="clearSource">清空预览</button></div>
  </div>
  <div class="research-options">
    <div class="r-heading"><b>02　研究目标</b></div>
    <label class="field">任务模板<select id="template"><option value="">自定义任务</option></select></label>
    <label class="field">任务要求<textarea id="goal" rows="4" maxlength="500" placeholder="说明研究问题、输出形式和验收条件"></textarea></label>
    <details><summary>交接单 · 自定义要求（选填）</summary><label class="field">禁止事项<textarea id="forbidden" rows="2" maxlength="1000"></textarea></label><label class="field">验收标准<textarea id="acceptance" rows="2" maxlength="1000"></textarea></label></details>
    <div class="r-heading"><b>03　分工与验收</b></div>
    <label class="field">执行路径<select id="routeMode"><option value="auto">自动判断</option><option value="full">完整协作</option><option value="direct">单模型直达（仅简单文本）</option></select></label>
    <div class="mini-note" id="routeHint"></div>
    <label class="field" id="directField">直达模型<select id="directModel"><option value="auto">跟随原写作方</option></select></label>
    <label class="field"><span id="writerCaption">阅读与写作</span><select id="writer"></select></label>
    <div class="field-row"><label class="field" id="cliField">Gemini CLI 套餐<select id="cliTier"></select></label>
      <label class="field">审核总轮数上限<select id="rounds"><option value="1">1 轮 · 不自动返修</option><option value="2" selected>2 轮 · 最多返修 1 次</option><option value="3">3 轮 · 最多返修 2 次</option><option value="4">4 轮 · 最多返修 3 次</option><option value="5">5 轮 · 最多返修 4 次</option></select></label></div>
    <label class="field-check" id="webField"><input type="checkbox" id="webFallback" checked>CLI 余量为零时使用 Edge 当前登录的 Gemini</label>
    <div id="distribution" class="mini-note"></div>
    <label class="field-check"><input type="checkbox" id="retry">临时网络故障自动重试一次</label>
    <div class="r-line"><span>人工通过后生成</span><label class="field-check"><input type="checkbox" id="wordOut" checked>Word</label><label class="field-check"><input type="checkbox" id="excelOut" checked>Excel</label></div>
    <div id="rWarning">提交后，任务要求、材料预览、规则和前序结果会交给所选模型。每轮返修会再次调用写作和审核模型。网页输入含上下文最多 1.8 万字符。</div>
  </div>`
  for(const title of Object.keys(templates))$('template').add(new Option(title,title))
  let previous=''
  $('template').onchange=()=>{
    if($('goal').value.trim()&&$('goal').value!==previous&&!confirm('要用模板替换当前任务要求吗？')){$('template').value=Object.keys(templates).find(x=>templates[x]===previous)||'';return}
    previous=templates[$('template').value]||''
    $('goal').value=previous
    length()
  }
  let files=[],selected=new Set(),limit=80,seq=0,busy=false
  const note=s=>$('readState').textContent=s
  function route(){
    return taskRoute({routeMode:$('routeMode').value,title:$('goal').value,source:$('source').value,
      template:$('template').value,forbidden:$('forbidden').value,acceptance:$('acceptance').value})
  }
  let routeChanged
  function length(){
    routeChanged?.(route())
    const n=$('source').value.length
    $('lengthHint').textContent=n.toLocaleString()+' / 90,000 字符'+(n>90000?' · 请删减':n>12500&&$('webFallback').checked?' · 网页可能超限，建议分段':'')
    $('submitTaskBtn').disabled=busy||n>90000
  }
  for(const key of ['source','goal','acceptance','forbidden','routeMode','directModel'])$(key).oninput=length
  $('clearSource').onclick=()=>{if(!$('source').value||confirm('清空预览文字？不会改动原文件。')){$('source').value='';length()}}
  function filtered(){
    const words=$('filterFiles').value.toLowerCase().split(/\s+/)
    return files.filter(f=>words.every(w=>f.name.toLowerCase().includes(w)))
  }
  function draw(){
    const result=filtered()
    $('fileCount').textContent=result.length+' 项 · 已选 '+selected.size
    $('paperList').innerHTML=result.slice(0,limit).map(f=>`<label title="${h(f.name)}"><input type="checkbox" data-index="${f.index}" ${selected.has(f)?'checked':''}><span>${h(f.name)}</span></label>`).join('')+
      (result.length>limit?'<button class="r-link" id="morePapers">显示更多</button>':'')
    if($('morePapers'))$('morePapers').onclick=()=>{limit+=100;draw()}
    $('paperList').hidden=!result.length
  }
  $('paperList').onchange=e=>{
    const f=files[Number(e.target.dataset.index)]
    if(e.target.checked)selected.add(f);else selected.delete(f)
    $('fileCount').textContent=filtered().length+' 项 · 已选 '+selected.size
  }
  $('filterFiles').oninput=()=>{limit=80;draw()}
  $('chooseAll').onclick=()=>{for(const f of filtered())selected.add(f);draw()}
  $('clearAll').onclick=()=>{selected.clear();draw()}
  function clear(){
    seq++;files=[];selected.clear();limit=80;$('filterFiles').value='';note('');draw()
  }
  async function load(){
    clear()
    const token=seq,id=$('project').value
    $('removeLib').hidden=id.length!==36
    if(!id)return
    note('正在列出文件名…')
    try{
      const r=await api('files',{id})
      if(token!==seq)return
      files=r.files.map((name,index)=>({name,index,project:id}))
      draw();note((r.limited?'列表达到上限，请添加更具体的子目录。':'')+(r.skipped?'部分目录无法访问。':''))
    }catch(e){if(token===seq)note('不能打开目录，请检查路径。')}
  }
  async function projects(id=''){
    const all=await api('projects')
    $('project').length=1
    for(const p of all){const opt=new Option(p.name,p.id);opt.title=p.root;$('project').add(opt)}
    $('project').value=id;lastProject=id;await load()
  }
  let lastProject=''
  $('project').onchange=()=>{
    if($('source').value.trim()&&!confirm('切换项目仍会保留已有预览文字。确认需要将这些文字一起用于新项目吗？')){
      $('project').value=lastProject
      return
    }
    lastProject=$('project').value
    load()
  }
  $('addLib').onclick=()=>{$('addArea').hidden=!$('addArea').hidden}
  $('registerDir').onclick=async()=>{
    try{
      const p=await api('projects/add',{root:$('dirPath').value.trim()})
      $('addArea').hidden=true;$('dirPath').value='';await projects(p.id)
    }catch(e){note(e.message)}
  }
  $('removeLib').onclick=async()=>{
    if(confirm('仅移除此项目入口，原目录和历史任务都会保留。')){
      try{await api('projects/remove',{id:$('project').value});await projects()}catch(e){note(e.message)}
    }
  }
  for(const [btn,id] of [['pickFiles','localFiles'],['pickFolder','localFolder']]){
    $(btn).onclick=()=>$(id).click()
    $(id).onchange=()=>{
      const list=Array.from($(id).files).filter(f=>type.test(f.name)&&!/(^|[\\/])(\.|~\$|node_modules[\\/])/.test(f.webkitRelativePath||f.name))
      if(!list.length)return note('没有找到支持的资料文件。')
      if(list.length>5000)return note('文件超过 5000 项，请改选子目录。')
      clear()
      files=list.map((file,index)=>({file,index,name:file.webkitRelativePath||file.name}))
      if(id==='localFiles'||files.length===1)selected=new Set(files)
      $(id).value='';draw()
    }
  }
  const encode=file=>new Promise((resolve,reject)=>{
    const reader=new FileReader()
    reader.onload=()=>resolve(reader.result.split(',')[1])
    reader.onerror=()=>reject(Error('无法读取本地文件'))
    reader.readAsDataURL(file)
  })
  $('readFiles').onclick=async()=>{
    if(busy){seq++;$('readFiles').textContent='正在中止…';return}
    if(!selected.size)return note('请先勾选文件。')
    const token=++seq,items=Array.from(selected),messages=[]
    busy=true;length()
    $('readFiles').textContent='中止导入'
    const opts={start:Number($('rFrom').value||1),end:Number($('rTo').value||1048576),sheet:$('sheet').value,forceOCR:$('forceOCR').checked}
    let good=0
    try{
      for(const f of items){
        if(seq!==token)break
        if($('source').value.length>=90000){messages.push('已到预览上限，剩余文件未读取。');break}
        note('提取中 '+(items.indexOf(f)+1)+' / '+items.length+' · '+f.name)
        try{
          if(f.file?.size>67108864)throw Error('超过 64 MB')
          const data=f.file?await encode(f.file):undefined
          if(token!==seq)break
          const out=await api('extract',{...opts,name:f.name,project:f.project,data})
          if(token!==seq)break
          $('source').value+=($('source').value?'\n\n':'')+'【文件 '+f.name+'】\n'+out.text
          selected.delete(f);good++
          messages.push(...out.warnings)
        }catch(e){messages.push(f.name+' · '+e.message)}
      }
    }finally{
      busy=false;$('readFiles').textContent='提取到预览';length();draw()
      note((token!==seq?'导入已中止。':'')+'已加入 '+good+' / '+items.length+' 份。'+Array.from(new Set(messages)).join(' '))
    }
  }
  length();projects().catch(e=>note(e.message))
  function options(){
    const chosen=route()
    if(chosen.mode==='direct'&&chosen.path!=='direct'&&!confirm(chosen.reason+'，将执行完整协作。确认继续？'))return null
    if($('source').value.length>14000&&$('webFallback').checked&&!$('writer').disabled&&$('writer').value!=='codex'&&!confirm('材料较长，若切换到网页，合并规则、规划或前稿后可能超过 1.8 万字符并暂停。确认保留现有材料提交吗？'))return null
    if(selected.size&&!confirm('勾选但还没有提取的文件不会发送。只提交预览区内已有的文字吗？'))return null
    return {routeMode:chosen.mode,directModel:chosen.path==='direct'?$('directModel').value:'auto',forbidden:$('forbidden').value,acceptance:$('acceptance').value,template:$('template').value,project:$('project').value,maxRounds:Number($('rounds').value),formats:[$('wordOut').checked?'docx':'',$('excelOut').checked?'xlsx':''].filter(Boolean)}
  }
  function reset(){
    $('routeMode').value=$('directModel').value='auto'
    $('forbidden').value=$('acceptance').value=$('goal').value=$('source').value=$('template').value=previous=''
    for(const id of ['rFrom','rTo','sheet'])$(id).value=''
    $('forceOCR').checked=false;selected.clear();draw();length();note('')
  }
  return {options,reset,length,onRoute(fn){routeChanged=fn}}
}
