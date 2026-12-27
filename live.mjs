import puppeteer from 'puppeteer-core'
const base='https://briefready-scope-twin-1ccv.vercel.app'
const post = async (p,b) => { const r=await fetch(base+p,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(b)}); return { status:r.status, body: await r.json().catch(()=>({})) } }
const wait=(ms)=>new Promise(r=>setTimeout(r,ms))
const out={}
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox','--disable-dev-shm-usage'], defaultViewport: { width: 1440, height: 900 } })
const p = await b.newPage()
p.on('console', m => { if (m.type()==='error') console.log('CONSOLE:', m.text().slice(0,160)) })
const header = () => p.evaluate(()=>{ const m=document.body.innerText.match(/BASELINE\s+([0-9A-F]{8,})/i); return m? m[1]:null })
await p.goto(base+'/',{waitUntil:'domcontentloaded'}); await wait(2500)
await p.evaluate(()=>{const el=[...document.querySelectorAll('button')].find(b=>/start guided tour/i.test(b.innerText)); if(el) el.click()}); await wait(500); await p.keyboard.press('Escape'); await wait(400)
await p.evaluate(()=>{const el=document.querySelector('[data-tour="example-brief"]'); if(el) el.click()}); await wait(400)
await p.evaluate(()=>{const el=document.querySelector('[data-tour="analyse"]'); if(el) el.click()}); await wait(14000)
// 1 advisor on User authentication
await p.evaluate(()=>{ const el=[...document.querySelectorAll('button')].find(b=>/^R\d+/.test((b.innerText||'').trim()) && /authentication/i.test(b.innerText)); if(el) el.click() })
await wait(2500)
const pt = await p.evaluate(()=>{const el=document.querySelector('[data-tour="advisor"]'); if(!el) return null; const r=el.getBoundingClientRect(); return {x:Math.round(r.left+r.width/2), y:Math.round(r.top+r.height/2)}})
if (pt) { await p.mouse.move(pt.x, pt.y); await wait(100); await p.mouse.down(); await wait(70); await p.mouse.up() }
await wait(7000)
out.advisor = await p.evaluate(()=>{ const opts=[...document.querySelectorAll('.adv-option')]; const f=opts[0]; const r=f? f.getBoundingClientRect():null
  return { options: opts.length, firstVisible: r? (r.top>=0 && r.top<innerHeight):null, firstTop: r? Math.round(r.top):null, label: (document.querySelector('[data-tour="advisor"]')||{}).innerText } })
await p.screenshot({ path: '/tmp/live-advisor.png' })
// 2 add-ons
await p.evaluate(()=>{const el=[...document.querySelectorAll('button')].find(b=>/^add-ons$/i.test((b.innerText||'').trim())); if(el) el.click()}); await wait(1500)
await p.evaluate(()=>{const el=[...document.querySelectorAll('button')].find(b=>/^send an sms when the order is ready$/i.test((b.innerText||'').trim())); if(el) el.click()}); await wait(500)
await p.evaluate(()=>{const el=[...document.querySelectorAll('button')].find(b=>/^simulate \d+ add-on/i.test((b.innerText||'').trim())); if(el) el.click()}); await wait(12000)
out.addons = await p.evaluate(()=>{ const nodes=[...document.querySelectorAll('.addons *')].filter(el=>/BUILD ORDER|WHAT EACH ADD-ON BRINGS/i.test(el.textContent||'')); const f=nodes[nodes.length-1]||nodes[0]; const r=f? f.getBoundingClientRect():null
  return { resultTop: r? Math.round(r.top):null, visible: r? (r.top>=0 && r.top<innerHeight):null, vh: innerHeight } })
await p.screenshot({ path: '/tmp/live-addons.png' })
await p.evaluate(()=>{ const el=[...document.querySelectorAll('button')].find(b=>/^close$/i.test((b.innerText||'').trim())); if(el) el.click() }); await wait(800)
// 3 + 4 compare and promote
const token = await p.evaluate(()=>{ for(const k of Object.keys(localStorage)){ const v=localStorage.getItem(k); if(v && /^[0-9a-f]{8,}$/i.test(v)) return v } return null })
const list = await post('/api/projects',{action:'list', owner_token: token})
const proj = (list.body.projects||[])[0]
const full = await post('/api/projects',{action:'get', project_id: proj.id, owner_token: token})
const project = full.body.project.project
const s1 = await post('/api/simulate',{project, change:'Let customers pay with UPI at checkout.'})
const s2 = await post('/api/simulate',{project, change:'Add customer reviews and star ratings on products.'})
await post('/api/scenarios',{action:'save',project_id:proj.id,name:'With UPI',change_text:'UPI',snapshot:s1.body.twin,impact:s1.body.impact,baseline_fingerprint:full.body.project.fingerprint})
await post('/api/scenarios',{action:'save',project_id:proj.id,name:'With reviews',change_text:'Reviews',snapshot:s2.body.twin,impact:s2.body.impact,baseline_fingerprint:full.body.project.fingerprint})
out.headerBefore = await header()
await p.evaluate(()=>{const el=[...document.querySelectorAll('button')].find(b=>/^scenarios$/i.test((b.innerText||'').trim())); if(el) el.click()}); await wait(3500)
await p.evaluate(()=>{ const boxes=[...document.querySelectorAll('input[type="checkbox"], .proj-check, [class*="pick"]')]; if(boxes[0]) boxes[0].click(); if(boxes[1]) boxes[1].click() }); await wait(600)
await p.evaluate(()=>{ const el=[...document.querySelectorAll('button')].find(b=>/^compare/i.test((b.innerText||'').trim())); if(el) el.click() }); await wait(6000)
out.compare = await p.evaluate(()=>{ const t=document.querySelector('.compare-table'); const rec=document.body.innerText.match(/Most practical of these:[^\n]{0,180}/)
  return { table: t? t.innerText.replace(/\s+/g,' ').slice(0,260):null, recommended: rec? rec[0]:null } })
await p.screenshot({ path: '/tmp/live-compare.png' })
await p.evaluate(()=>{ const el=[...document.querySelectorAll('button')].find(b=>/promote to the plan/i.test((b.innerText||'').trim())); if(el) el.click() }); await wait(7000)
out.headerAfter = await header()
console.log(JSON.stringify(out,null,1))
await b.close()
