import puppeteer from 'puppeteer-core'
const base='https://briefready-scope-twin-1ccv.vercel.app'
const wait=(ms)=>new Promise(r=>setTimeout(r,ms))
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox','--disable-dev-shm-usage'], defaultViewport: { width: 1440, height: 900 } })
const p = await b.newPage()
p.on('console', m => { if (m.type()==='error') console.log('CONSOLE:', m.text().slice(0,180)) })
p.on('pageerror', e => console.log('PAGE ERROR:', String(e).slice(0,180)))
const net=[]; p.on('response', async (r)=>{ if(!r.url().includes('/api/')) return; let a=''; try{const pd=r.request().postData(); a=pd?JSON.parse(pd).action||'':''}catch(e){}; net.push({a,s:r.status(),u:r.url().replace(base,''),t:Date.now()}) })
const sheet = () => p.evaluate(()=>{const s=document.querySelector('.s-sheet'); return s? s.innerText.replace(/\s+/g,' ').slice(0,420):null})
const header = () => p.evaluate(()=>{const m=document.body.innerText.match(/BASELINE\s+([0-9A-F]{8,})/i); return m&&m[1]})
await p.goto(base+'/',{waitUntil:'domcontentloaded'}); await wait(2500)
await p.evaluate(()=>{const el=[...document.querySelectorAll('button')].find(b=>/start guided tour/i.test(b.innerText)); if(el) el.click()}); await wait(500); await p.keyboard.press('Escape'); await wait(400)
await p.evaluate(()=>{const el=document.querySelector('[data-tour="example-brief"]'); if(el) el.click()}); await wait(500)
await p.evaluate(()=>{const el=document.querySelector('[data-tour="analyse"]'); if(el) el.click()})
for (let i=0;i<40;i++){ await wait(1500); if (await p.evaluate(()=>!!document.querySelector('.s-req'))) break }
await wait(4000)
const setText = async (sel, text, tag) => p.evaluate(([s,t,tg])=>{ const input=document.querySelector(s); if(!input) return false
  const proto = input.tagName==='TEXTAREA'?window.HTMLTextAreaElement.prototype:window.HTMLInputElement.prototype
  Object.getOwnPropertyDescriptor(proto,'value').set.call(input,t); input.dispatchEvent(new Event('input',{bubbles:true})); return true }, [sel,text,tag])
await setText('[data-tour="change-input"]','Let customers pay with UPI at checkout.')
await wait(500)
await p.evaluate(()=>{ const el=document.querySelector('[data-tour="simulate-button"]')||[...document.querySelectorAll('button')].find(b=>/simulate impact/i.test(b.innerText)); if(el) el.click() })
for (let i=0;i<30;i++){ await wait(1500); if (await p.evaluate(()=>!!document.querySelector('[data-tour="impact"]'))) break }
await p.evaluate(()=>{const el=[...document.querySelectorAll('button')].find(b=>/^scenarios$/i.test((b.innerText||'').trim())); if(el) el.click()})
let fieldReady=false
for (let i=0;i<20;i++){ await wait(1000); fieldReady = await p.evaluate(()=>{const el=document.querySelector('#scenario-name'); return !!(el && !el.disabled)}); if(fieldReady) break }
console.log('name field ready:', fieldReady)
await setText('#scenario-name','With UPI'); await wait(500)
await p.evaluate(()=>{ const el=[...document.querySelectorAll('.s-sheet button')].find(b=>/^save scenario$/i.test((b.innerText||'').trim())); if(el) el.click() })
await wait(6000)
const afterSave = await sheet()
console.log('AFTER SAVE:', afterSave && afterSave.slice(0,320))
const before = await header(); const t0 = Date.now()
const btn = await p.evaluate(()=>{ const el=[...document.querySelectorAll('.s-sheet button')].find(b=>/promote to the plan/i.test((b.innerText||'').trim())); if(!el) return null; const r=el.getBoundingClientRect(); return {x:Math.round(r.left+r.width/2), y:Math.round(r.top+r.height/2)} })
if (btn) { await p.mouse.move(btn.x, btn.y); await wait(150); await p.mouse.down(); await wait(90); await p.mouse.up() }
await wait(8000)
console.log('PROMOTE fired:', JSON.stringify(net.filter(n=>n.a==='promote').map(n=>({s:n.s,ms:n.t-t0}))))
console.log('header before/after:', before, '/', await header())
console.log('AFTER PROMOTE:', (await sheet())?.slice(0,220))
await p.screenshot({ path: '/tmp/verify-live.png' })
await b.close()
