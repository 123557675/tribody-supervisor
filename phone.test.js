const {test}=require('node:test')
const assert=require('node:assert/strict')
const {DatabaseSync}=require('node:sqlite')
const https=require('node:https')
const {EventEmitter}=require('node:events')
const {Readable}=require('node:stream')
const {local,interfaces,createPhone,qr}=require('./phone')
test('LAN excludes routed networks, public IPs and loopback',()=>{
  const n={address:'192.168.1.100',netmask:'255.255.255.0'}
  assert(local(n,'192.168.1.2'))
  for(const ip of ['192.168.2.4','8.8.8.8','127.0.0.1','100.66.77.88'])assert(!local(n,ip))
})
test('address QR code is generated on this PC without a network service',()=>{
  assert(qr('https://tribody.example/').startsWith('data:image/png;base64,iVBOR'))
})
test('protected phone routes, origin, one-use PIN, expiry, lockout, session revocation',async t=>{
  // Fake the network listener. No inbound port, external calls or user sessions.
  const net=interfaces()[0]
  if(!net)return t.skip('no private address')
  const db=new DatabaseSync(':memory:')
  const mock=new EventEmitter()
  mock.listen=(port,addr,cb)=>{mock.listening=true;cb()}
  mock.address=()=>({port:18771})
  mock.close=()=>{mock.listening=false}
  mock.closeAllConnections=()=>{}
  t.mock.method(https,'createServer',()=>mock)
  const phone=createPhone(db,()=>{},18771)
  const admin=async action=>(await phone.admin({channel:'lan',address:net.address,action})).lan
  await admin('start')
  const host=net.address+':18771'
  async function call(route,body,cookie,origin='https://'+host){
    const req=Readable.from(body?[JSON.stringify(body)]:[])
    req.url=route;req.method=body?'POST':'GET'
    req.headers={host,origin,cookie,'content-type':'application/json','x-tribody':'1'}
    const res={setHeader(k,v){this[k]=v},end(data){this.body=data}}
    res.pass=await phone.authorize(req,res,'lan',(_,status=200)=>res.status=status)
    return res
  }
  assert.equal((await call('/api/state')).status,401)
  assert.equal((await call('/api/phone',{action:'status'})).status,401)
  assert((await call('/')).body.toString().includes('pairForm'))
  assert((await call('/manifest.webmanifest')).pass)
  let pin=(await admin('pin')).pin
  const wrong=pin.code==='00000000'?'10000000':'00000000'
  for(let i=0;i<5;i++)assert.equal((await call('/api/pair',{code:wrong})).status,401)
  assert.equal((await call('/api/pair',pin)).status,401)
  pin=(await admin('pin')).pin
  assert.equal((await call('/api/pair',pin,null,'https://example.com')).status,403)
  const good=await call('/api/pair',pin)
  const cookie=good['Set-Cookie'].split(';')[0]
  assert.match(good['Set-Cookie'],/HttpOnly; Secure; SameSite=Lax/)
  assert.equal((await call('/api/pair',pin)).status,401)
  assert((await call('/api/state',null,cookie)).pass)
  assert((await call('/api/export',{},cookie)).pass)
  for(const p of ['/api/projects/add','/api/phone','/api/rules'])assert.equal((await call(p,{},cookie)).status,403)
  await admin('revoke')
  assert.equal((await call('/api/state',null,cookie)).status,401)
  const clock=t.mock.method(Date,'now',()=>12345)
  const expired=(await admin('pin')).pin
  clock.mock.mockImplementation(()=>expired.expires+1)
  assert.equal((await call('/api/pair',expired)).status,401)
  phone.close()
  db.close()
})
test('funnel channel enforces 7-day sessions, ACL error guidance, and /api/pair rate limit',async t=>{
  const child=require('node:child_process')
  const http=require('node:http')
  const {PassThrough}=require('node:stream')
  const db=new DatabaseSync(':memory:')
  const mockSrv=new EventEmitter()
  mockSrv.listen=(port,addr,cb)=>{mockSrv.listening=true;cb()}
  mockSrv.address=()=>({port:18772})
  mockSrv.close=()=>{mockSrv.listening=false}
  mockSrv.closeAllConnections=()=>{}
  t.mock.method(http,'createServer',()=>mockSrv)
  let spawnedArgs=null
  let fakeProc=null
  t.mock.method(child,'spawn',(_exe,args)=>{
    spawnedArgs=args
    fakeProc=new EventEmitter()
    fakeProc.stdout=new PassThrough()
    fakeProc.stdin=new PassThrough()
    fakeProc.exitCode=null
    fakeProc.kill=()=>{fakeProc.exitCode=0}
    return fakeProc
  })
  const phone=createPhone(db,()=>{},18772)
  try{
    const admin=async action=>(await phone.admin({channel:'funnel',action})).funnel
    await admin('start')
    assert.equal(spawnedArgs[2],'funnel')
    fakeProc.stdout.write(JSON.stringify({error:'funnel_acl',detail:'denied'})+'\n')
    await new Promise(r=>setTimeout(r,30))
    assert.match((await admin('status')).error,/nodeAttrs/)
    fakeProc.stdout.write(JSON.stringify({host:'tribody.example.ts.net'})+'\n')
    await new Promise(r=>setTimeout(r,30))
    const host='tribody.example.ts.net'
    async function call(route,body,cookie){
      const req=Readable.from(body?[JSON.stringify(body)]:[])
      req.url=route;req.method=body?'POST':'GET'
      req.headers={host,origin:'https://'+host,cookie,'content-type':'application/json','x-tribody':'1'}
      const res={setHeader(k,v){this[k]=v},end(data){this.body=data}}
      res.pass=await phone.authorize(req,res,'funnel',(_,status=200)=>res.status=status)
      return res
    }
    const pin=(await admin('pin')).pin
    const good=await call('/api/pair',pin)
    assert.match(good['Set-Cookie'],/HttpOnly; Secure; SameSite=Lax; Max-Age=604800/)
    const cookie=good['Set-Cookie'].split(';')[0]
    // Unauthenticated root returns pair.html with manifest link + no-store
    const pairPage=await call('/')
    assert(pairPage.body.toString().includes('rel="manifest"'))
    assert.equal(pairPage['Cache-Control'],'no-store')
    // Same-origin session check returns 200 with valid cookie, 401 without
    assert.equal((await call('/api/session')).status,401)
    assert.equal((await call('/api/session',null,cookie)).status,200)
    // Cross-site requests to /api/* remain blocked even with SameSite=Lax
    const crossReq=Readable.from([])
    crossReq.url='/api/state';crossReq.method='GET'
    crossReq.headers={host,origin:'https://evil.example',cookie,'sec-fetch-site':'cross-site'}
    const crossRes={setHeader(k,v){this[k]=v},end(d){this.body=d}}
    crossRes.pass=await phone.authorize(crossReq,crossRes,'funnel',(_,status=200)=>crossRes.status=status)
    assert.equal(crossRes.status,403)
    // Unpair clears cookie with matching SameSite=Lax
    const unpairRes=await call('/api/unpair',{},cookie)
    assert.match(unpairRes['Set-Cookie'],/SameSite=Lax; Max-Age=0/)
    assert.equal((await call('/api/session',null,cookie)).status,401)
    // Re-pair to verify remaining authorization checks
    const pin2=(await admin('pin')).pin
    const good2=await call('/api/pair',pin2)
    const cookie2=good2['Set-Cookie'].split(';')[0]
    assert((await call('/api/state',null,cookie2)).pass)
    for(const p of ['/api/phone','/api/projects/add','/api/rules'])assert.equal((await call(p,{},cookie2)).status,403)
    // Rate limit: 10 attempts inside 30s -> 11th returns 429
    await admin('pin')
    for(let i=0;i<10;i++)await call('/api/pair',{code:'00000000'})
    assert.equal((await call('/api/pair',{code:'00000000'})).status,429)
  }finally{
    phone.close()
    db.close()
  }
})
