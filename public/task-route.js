// Same deterministic decision in the form and in the queue. No model is called.
function taskRoute(input){
  const mode=input.routeMode??'auto'
  if(!['auto','full','direct'].includes(mode))throw Error('执行路径无效')
  const full=reason=>({mode,path:'full',reason})
  if(mode==='full')return full('手动选择完整协作')
  const title=String(input.title||'').trim()
  const source=String(input.source||'')
  if(!title||!source.trim())return full('请填写任务和材料')
  if(source.length>3000)return full('材料超过 3000 字符')
  if((source.match(/【文件[ \t]+/g)||[]).length>1)return full('包含多份材料')
  if(input.template&&!['文字润色','短文总结','格式整理'].includes(input.template))return full('科研模板需要完整协作')
  const risk=/科研|学术|方法学|拟合|模型参数|测量数据|样本量|显著差异|误差分析|置信区间|置信水平|假设检验|数据核实|补引|引证|论文|研究|期刊|摘要撰写|参考文献|文献|引[用文]|核[验对查]|审[稿核]|查证|验证|综述|数据分析|统计|实验|成因|因果|地裂缝|地下水|钻孔|探槽|回归分析|显著性|证据|参考资料|出处|DOI\b|\b10\.\d{4,9}\/|et al\.|citation|references?\b|research|verify|cross.check|bibliograph|\[\d+(?:[-,，]\d+)*\]|〔(?:PDF |Word |图像 |.+ 行 \d)|OCR 待核对/i
  if(risk.test([title,input.acceptance,input.forbidden,source].join('\n')))return full('涉及科研、核验或专业材料')
  if(/对比|分析|比较|推导|计算|推断|审查|检索|搜索|多篇|多份|多文档|多文件|综合|翻译|写代码|联网|补充事实|检查事实|评估|论证|compare|analy[sz]|calculate|fact.check/i.test(title+' '+(input.acceptance||'')))return full('需要多步处理')
  const intent=/润色|总结|概括|归纳|整理(?:(?:以下|这段|这篇|下面的?)?(?:文字|文本|短文|内容|通知|邮件)?的?)格式|格式整理|排版|调整格式|统一格式/g
  const modifiers=/请帮我|请|帮我|仅|只需|只|简单地|简单|一下|把|对|将|做个|做|这段|这篇|以下|下列|下面|提供的|给出的|这份|一段|下文|这|材料|文字|文案|文本|短文|内容|通知|邮件|段落|中文|英文|句子|原文|的|进行|为|成|按|条|点|分条|列表|清单|句话|话|简短|简洁|通顺|自然|保留原意|不改变原意|不改原意|保持原意|字以内|字内|字|以内|[一二三四五\d]/gu
  const compact=title.replace(/[\s，。！、,.:：;；]/g,'')
  const matches=compact.match(intent)||[]
  // Only a single, explicit intent qualifies automatically. Unrecognized modifiers stay full.
  const known=matches.length===1&&compact.replace(intent,'').replace(modifiers,'')===''
  if(mode==='auto'&&(!known||String(input.acceptance||'').trim()||String(input.forbidden||'').trim()))return full('任务要求需要进一步判断')
  if(mode==='direct'&&(matches.length+(title.match(/优化措辞|改写语句|梳理格式|\bpolish\b|\bsummari[sz]e\b|\breformat\b/gi)||[]).length!==1||/并且|并|同时|然后|还要|再做|以及|另外|除此|核实|检查|写作|推理|证明|论述|预测|\band\b/i.test(title)))return full('无法确认是单一的简单文本任务')
  return {mode,path:'direct',reason:mode==='direct'?'手动选择简单文本直达':'单份短文本 · '+matches[0]}
}
if(typeof module!=='undefined')module.exports=taskRoute
