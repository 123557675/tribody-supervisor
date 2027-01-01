let installEvent
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installEvent=e})
if('serviceWorker' in navigator&&location.protocol==='https:'&&window.isSecureContext){
  navigator.serviceWorker.register('/sw.js').catch(()=>{})
}
window.phonePanel=async function({api,toast,state}){
  if(document.getElementById('phonePanel'))return
  const dialog=document.createElement('dialog')
  dialog.id='phonePanel'
  document.body.append(dialog)
  const $=id=>dialog.querySelector('#'+id)
  const paired=state.env?.channel||location.protocol==='https:'
  dialog.innerHTML='<div class="modal-head"><h3>手机连接</h3><button id="phoneClose" class="btn-icon" aria-label="关闭">✕</button></div><div id="phoneBody"></div>'
  dialog.showModal()
  $('phoneClose').onclick=()=>dialog.close()
  let timer
  dialog.onclose=()=>{clearInterval(timer);dialog.remove()}
  const body=$('phoneBody')
  if(paired){
    body.innerHTML='<h3>小米手机 · 桌面入口</h3><p>用 Chrome 打开当前网址，点右上角 ⋮ → 添加到主屏幕（或安装和创建快捷方式）→ 安装。系统提示时允许添加桌面快捷方式。</p><button id="installPhone" class="btn-primary">添加到手机桌面</button><p>切换到移动网络时，请用 Tailscale 私网地址，并保持 Tailscale 已连接。退出配对会清除本机授权，不会停止电脑任务。</p><button id="logoutPhone" class="btn-ghost">退出此设备</button>'
    if(state.env?.channel==='funnel'){
      body.querySelectorAll('p')[1].textContent='这是 Tailscale Funnel 固定公网地址。保持自由猫开启即可访问，无需在手机连接 Tailscale。配对最长 7 天，可随时在电脑撤销。'
    }else if(location.hostname.endsWith('.trycloudflare.com')){
      body.querySelectorAll('p')[1].textContent='这是免费临时地址。保持自由猫开启即可使用。电脑端关闭或重启后，桌面图标仍指向旧地址，需要重新扫码。配对最长 24 小时。'
    }
    $('installPhone').onclick=async()=>{
      if(!installEvent){toast('请在浏览器菜单中选择“添加到主屏幕”');return}
      await installEvent.prompt();installEvent=null
    }
    $('logoutPhone').onclick=async()=>{try{await api('unpair',{});location.replace('/')}catch(e){toast(e.message)}}
    return
  }
  body.innerHTML=`<div class="phoneTabs"><button id="funnelTab">固定公网</button><button id="cloudTab">临时免费</button><button id="remoteTab">私网</button><button id="lanTab">局域网</button></div>
    <div id="funnelHelp"><p><b>推荐 · Tailscale Funnel</b>：固定 HTTPS 网址 <code>https://tribody.&lt;tailnet&gt;.ts.net/</code>，电脑不装全局 VPN、不影响自由猫与日本落地 IP；手机 Chrome 直接打开，无需安装 Tailscale。</p>
    <p>首次使用需在 <a href="https://login.tailscale.com/admin/dns" target="_blank" rel="noreferrer">Tailscale DNS</a> 开启 MagicDNS 与 HTTPS，并在 <a href="https://login.tailscale.com/admin/acls" target="_blank" rel="noreferrer">Access Controls</a> 添加 <code>"nodeAttrs":[{"target":["autogroup:member"],"attr":["funnel"]}]</code>。配对最长 7 天，证书域名会进入公开证书日志。</p></div>
    <div id="cloudHelp" hidden><p>手机保留自由猫，用 Chrome 扫码访问。无需安装 Tailscale，也不用购买域名。</p><p>临时公网地址经 Cloudflare 转发，配对后才能访问资料。地址仅在本次隧道运行期间有效，配对最长 24 小时。新网址首次访问可能要等 15–30 秒，不用时请关闭入口。</p></div>
    <div id="remoteHelp" hidden><p>在小米手机安装 <a href="https://tailscale.com/download/android" target="_blank" rel="noreferrer">Tailscale</a>。电脑和手机登录同一私网，手机保持连接。仅向私网提供 HTTPS。</p>
    <p>首次连接需要授权设备 tribody。请确认私网已启用 MagicDNS 和 HTTPS。若提示未开启，请前往 <a href="https://login.tailscale.com/admin/dns" target="_blank" rel="noreferrer">Tailscale DNS</a> 开启所需选项后重连。与「固定公网」共用同一节点，切换时自动互斥。</p></div>
    <div id="lanHelp" hidden><p>仅在可信的同一 Wi-Fi 使用。直连采用本机 HTTPS 证书。若手机不能验证证书，请改用固定公网入口，不要忽略证书警告。校园网设备隔离或防火墙可能阻止直连。</p>
    <select id="netSelect" aria-label="选择本机网卡"></select></div>
    <div class="phoneControls"><button id="startPhone" class="btn-primary">开启</button><button id="stopPhone" class="btn-ghost">关闭入口</button><span id="remoteStatus"></span></div>
    <a id="tsLogin" target="_blank" rel="noreferrer" hidden>登录 Tailscale 并授权这台电脑 ↗</a>
    <div id="phoneReady" hidden><div class="phoneConnect"><img id="phoneQR" width="164" height="164" alt="手机访问地址二维码">
    <div><b>1　用手机浏览器打开</b><p id="phoneURL"></p>
    <b>2　输入本次配对码</b><p><button id="createCode" class="btn-primary">生成配对码</button></p>
    <strong id="pairDigits"></strong><div id="expiry"></div></div></div>
    <p id="fp"></p><p>配对后可查看项目材料、派发任务、调整分工、审批并下载成果。二维码仅含地址，配对码仅可使用一次，请勿转发。</p>
    <div class="phoneControls"><span id="pairCount"></span><button id="revokePhone" class="btn-ghost">撤销此入口全部配对</button></div></div>
    <p class="phoneTip">手机桌面入口　用 Chrome 打开访问地址，配对后点「手机端」或浏览器菜单 → 添加到主屏幕。</p>`
  let channel='funnel',pending=false,latest
  function render(){
    $('funnelTab').classList.toggle('current',channel==='funnel')
    $('funnelHelp').hidden=channel!=='funnel'
    $('cloudTab').classList.toggle('current',channel==='cloud')
    $('cloudHelp').hidden=channel!=='cloud'
    $('lanTab').classList.toggle('current',channel==='lan')
    $('remoteTab').classList.toggle('current',channel==='remote')
    $('lanHelp').hidden=channel!=='lan'
    $('remoteHelp').hidden=channel!=='remote'
    if(!latest)return
    const c=latest[channel]
    if(!c){$('remoteStatus').textContent='请重启电脑端监工台以加载新入口';$('startPhone').disabled=true;return}
    const select=$('netSelect')
    if(select.dataset.list!==JSON.stringify(latest.networks)){
      select.dataset.list=JSON.stringify(latest.networks)
      select.replaceChildren(...latest.networks.map(n=>new Option(n.name+' · '+n.address,n.address)))
    }
    $('startPhone').hidden=c.enabled&&!c.error
    $('startPhone').disabled=channel==='lan'&&!select.value
    $('startPhone').textContent=c.error?'重新连接':channel==='funnel'?'开启固定公网':channel==='cloud'?'开启免费入口':channel==='remote'?'开启私网':'开启局域网'
    $('stopPhone').hidden=!c.enabled&&!c.error
    $('tsLogin').hidden=!c.login
    if(c.login)$('tsLogin').href=c.login
    else $('tsLogin').removeAttribute('href')
    $('remoteStatus').textContent=c.error||(c.url?'已开启':c.login?'等待本人登录':c.enabled?'正在连接…':channel==='lan'&&!select.value?'未检测到局域网网卡':'已关闭')
    $('phoneReady').hidden=!c.url
    $('phoneQR').hidden=!c.image
    if(c.image&&$('phoneQR').getAttribute('src')!==c.image)$('phoneQR').src=c.image
    $('phoneURL').textContent=c.url||''
    if(channel==='cloud'&&c.url)$('phoneURL').title='临时网址 · 重启后改变'
    else if(channel==='funnel'&&c.url)$('phoneURL').title='固定公网网址 · 无需手机 VPN'
    $('pairDigits').textContent=c.pin?.code||''
    $('expiry').textContent=c.pin?'剩余 '+Math.max(0,Math.ceil((c.pin.expires-Date.now())/1000))+' 秒':''
    $('createCode').textContent=c.pin?'更换配对码':'生成配对码'
    $('pairCount').textContent='已配对 '+c.paired+' 台'
    $('fp').textContent=c.fingerprint?'证书 SHA-256　'+c.fingerprint:''
  }
  async function request(action='status'){
    if(pending)return
    pending=true
    try{latest=await api('phone',{action,channel,address:$('netSelect').value});render()}
    catch(e){$('remoteStatus').textContent='连接失败 · '+e.message}
    finally{pending=false}
  }
  for(const k of ['funnel','cloud','remote','lan'])$(k+'Tab').onclick=()=>{if(!pending){channel=k;render()}}
  for(const [id,act] of Object.entries({startPhone:'start',stopPhone:'stop',createCode:'pin',revokePhone:'revoke'})){
    $(id).onclick=()=>{if(['stop','revoke'].includes(act)&&!confirm('将注销此入口所有已配对设备，电脑任务继续执行。确认吗？'))return;request(act)}
  }
  render()
  await request()
  if(dialog.open)timer=setInterval(()=>request(),2500)
}
