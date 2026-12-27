import puppeteer from 'puppeteer-core'
const wait=(ms)=>new Promise(r=>setTimeout(r,ms))
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage'],defaultViewport:{width:1440,height:900}})
const p=await b.newPage(); const errs=[]
p.on('pageerror',e=>errs.push(String(e.message).slice(0,120)))
p.on('console',m=>{if(m.type()==='error') errs.push(m.text().slice(0,120))})
await p.goto('https://briefready-scope-twin-1ccv.vercel.app/',{waitUntil:'domcontentloaded'}); await wait(2200)
await p.evaluate(()=>{const el=[...document.querySelectorAll('button')].find(n=>/skip|explore on my own/i.test(n.innerText)); if(el) el.click()}); await wait(700)
await p.evaluate(()=>{const el=[...document.querySelectorAll('button')].find(n=>/use example brief/i.test(n.innerText)); if(el) el.click()}); await wait(600)
await p.evaluate(()=>{const el=[...document.querySelectorAll('button')].find(n=>/analyse brief/i.test(n.innerText)); if(el) el.click()})
for(let i=0;i<30;i++){await wait(1500); if(await p.evaluate(()=>document.querySelectorAll('[class*="req"]').length>0)) break}
await wait(2500)
const clicked=await p.evaluate(()=>{
  const els=[...document.querySelectorAll('button, li, [role="button"], [class*="req"], [class*="card"]')]
  const el=els.find(n=>/authentication/i.test(n.innerText) && n.innerText.length<200)
  if(!el) return false
  el.click(); return true
})
console.log('clicked requirement', clicked)
await wait(2000)
const found=await p.evaluate(()=>({toggle:[...document.querySelectorAll('button')].some(n=>/could this be done another way/i.test(n.innerText))}))
await p.evaluate(()=>{const el=[...document.querySelectorAll('button')].find(n=>/could this be done another way/i.test(n.innerText)); if(el) el.click()})
await wait(9000)
const after=await p.evaluate(()=>({options:document.querySelectorAll('.adv-option').length, text:(document.body.innerText.match(/OTHER WAYS TO GET THE SAME OUTCOME[\s\S]{0,120}/)||[''])[0].replace(/\s+/g,' ')}))
await p.screenshot({path:'/tmp/live-advisor.png'})
console.log(JSON.stringify({found,after,errs:errs.slice(0,3)}))
await b.close()
