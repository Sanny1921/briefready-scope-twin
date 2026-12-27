import puppeteer from 'puppeteer-core'
const wait=(ms)=>new Promise(r=>setTimeout(r,ms))
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage'],defaultViewport:{width:1440,height:900}})
const p=await b.newPage()
await p.goto('http://127.0.0.1:8000/',{waitUntil:'domcontentloaded'}); await wait(2000)
await p.evaluate(()=>{const el=[...document.querySelectorAll('button')].find(n=>/skip|explore on my own/i.test(n.innerText)); if(el) el.click()}); await wait(600)
await p.evaluate(()=>{const el=[...document.querySelectorAll('button')].find(n=>/use example brief/i.test(n.innerText)); if(el) el.click()}); await wait(500)
await p.evaluate(()=>{const el=[...document.querySelectorAll('button')].find(n=>/analyse brief/i.test(n.innerText)); if(el) el.click()})
for(let i=0;i<40;i++){await wait(1500); if(await p.evaluate(()=>document.querySelectorAll('[class*="req"]').length>0)) break}
await wait(2500)
const info=await p.evaluate(()=>{
  const btns=[...document.querySelectorAll('button')].map(n=>({t:(n.innerText||'').trim().slice(0,24), a:n.getAttribute('aria-label'), h:n.getAttribute('aria-haspopup'), c:(n.className||'').toString().slice(0,40)}))
  return {buttons: btns.filter(x=>x.a||x.h||/menu|more/i.test(x.c)), count: btns.length}
})
console.log(JSON.stringify(info,null,1))
await b.close()
