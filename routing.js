// 分数代表决策分工，不代表消耗比例或性能跑分。
const tiers=['unknown','free','plus','pro','ultra']
const weights={cli:[55,60,50,50,50],web:[75,80,70,60,60]}
function policy(channel,tier='unknown',model=''){
  const index=tiers.indexOf(tier)
  if(index<0||!Object.hasOwn(weights,channel))throw Error('无法识别分配策略')
  const codex=weights[channel][index]
  return {channel,tier,model,codex,gemini:100-codex,
    writer:codex>=75?'摘录关键证据和局限，提供一句候选表述':
      codex>=65?'提取证据，按规划写出简洁初稿，不作最终判断':
      codex>50?'撰写完整初稿，并标出需要核查的论断':'独立完成证据梳理、写作和逐项自检',
    review:codex>=75?'从原文独立起草定稿，交叉检查候选表述后说明取舍':
      codex>=65?'独立核对每项事实与数值，裁定措辞，另列可直接使用的定稿':
      codex>50?'审读初稿，修正有问题的表述并给出定稿':'审核证据和初稿，合格则保留原稿，发现问题再给修改建议'}
}
function describe(p){
  return (p.channel==='web'?'Gemini 网页':'Gemini CLI')+' · '+p.tier+' · Codex '+p.codex+'% / Gemini '+p.gemini+'%'
}
module.exports={tiers,weights,policy,describe}
