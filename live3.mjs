import puppeteer from 'puppeteer-core'
const base='https://briefready-scope-twin-1ccv.vercel.app'
const post = async (p,b) => { const r=await fetch(base+p,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(b)}); return { status:r.status, body: await r.json().catch(()=>({})) } }
const wait=(ms)=>new Promise(r=>setTimeout(r,ms))
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox','--disable-dev-shm-usage'], defaultViewport: { width: 1440, height: 900 } })
const p = await b.newPage()
const out={}
const header = () => p.evaluate(()=>{ const m=document.body.innerText.match(/BASELINE\s+([0-9A-F]{8,})/i); return m? m[1]:null })
await p.goto(base+'/',{waitUntil:'domcontentloaded'}); await wait(2500)
await p.evaluate(()=>{const el=[...document.querySelectorAll('button')].find(b=>/start guided tour/i.test(b.innerText)); if(el) el.click()}); await wait(500); await p.keyboard.press('Escape'); await wait(400)
await p.evaluate(()=>{const el=document.querySelector('[data-tour="example-brief"]'); if(el) el.click()}); await wait(500)
await p.evaluate(()=>{const el=document.querySelector('[data-tour="analyse"]'); if(el) el.click()})
let ready=false
for (let i=0;i<40;i++){ await wait(1500); ready = await p.evaluate(()=>!!document.querySelector('.s-req')); if(ready) break }
out.analysisSettled = ready
await p.evaluate(()=>{ const el=[...document.querySelectorAll('button')].find(b=>/^R\d+/.test((b.innerText||'').trim()) && /authentication/i.test(b.innerText)); if(el) el.click() }); await wait(2500)
const pt = await p.evaluate(()=>{const el=document.querySelector('[data-tour="advisor"]'); if(!el) return null; const r=el.getBoundingClientRect(); return {x:Math.round(r.left+r.width/2), y:Math.round(r.top+r.height/2)}})
if (pt) { await p.mouse.move(pt.x, pt.y); await wait(120); await p.mouse.down(); await wait(80); await p.mouse.up() }
await wait(9000)
out.advisor = await p.evaluate(()=>{ const opts=[...document.querySelectorAll('.adv-option')]; const f=opts[0]; const r=f? f.getBoundingClientRect():null
  return { options: opts.length, firstTop: r? Math.round(r.top):null, visible: r? (r.top>=0 && r.top<innerHeight):null, toggle: (document.querySelector('[data-tour="advisor"]')||{}).innerText } })
await p.screenshot({ path: '/tmp/live3-advisor.png' })
console.log(JSON.stringify(out))
await b.close()
