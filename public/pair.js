const form=document.querySelector('#pairForm')
// If Android standalone launch dropped cookies on the initial document intent,
// do one same-origin session probe before asking the user to re-pair.
;(async()=>{
  try{
    if(sessionStorage.getItem('tbo_pair_checked')==='1')return
    const r=await fetch('/api/session',{credentials:'same-origin',cache:'no-store'})
    if(r.ok){
      sessionStorage.setItem('tbo_pair_checked','1')
      location.replace('/')
    }
  }catch{}
})()
form.onsubmit=async e=>{
  e.preventDefault()
  const button=form.querySelector('button')
  button.disabled=true
  try{
    const r=await fetch('/api/pair',{method:'POST',headers:{'Content-Type':'application/json','X-Tribody':'1'},body:JSON.stringify({code:document.querySelector('#pin').value.trim()})})
    if(!r.ok)throw Error((await r.json()).error||'配对失败')
    try{sessionStorage.removeItem('tbo_pair_checked')}catch{}
    location.replace('/')
  }catch(e){document.querySelector('#msg').textContent=e.message;button.disabled=false}
}
