// Never persist research data, credentials or API responses in Cache Storage.
self.addEventListener('install',()=>self.skipWaiting())
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()))
self.addEventListener('fetch',event=>{
  if(event.request.mode==='navigate')event.respondWith(fetch(event.request).catch(()=>new Response(
    '<!doctype html><html lang="zh-CN"><meta name="viewport" content="width=device-width,initial-scale=1"><title>三体监工台</title><body style="background:#080e1a;color:white;padding:30px;font-family:sans-serif"><h2>电脑暂时未连接</h2><p>请确认电脑监工台和手机入口已开启。若是临时网址，重启后会改变，请重新扫码；固定公网网址可直接刷新重试。</p><a style="color:#5fbaff" href="/">重新连接</a></body></html>',
    {headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}}
  )))
})
