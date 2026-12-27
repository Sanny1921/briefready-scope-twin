import puppeteer from 'puppeteer-core'
const base='http://127.0.0.1:8000'
const post = async (p,b) => { const r=await fetch(base+p,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(b)}); return { status:r.status, body: await r.json().catch(()=>({})) } }
const wait=(ms)=>new Promise(r=>setTimeout(r,ms))
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox','--disable-dev-shm-usage'], defaultViewport: { width: 1440, height: 900 } })
const p = await b.newPage()
p.on('console', m => { if (m.type()==='error') console.log('CONSOLE:', m.text().slice(0,180)) })
const header = () => p.evaluate(()=>{const m=document.body.innerText.match(/BASELINE\s+([0-9A-F]{8,})/i); return m&&m[1]})
await p.goto(base+'/',{waitUntil:'domcontentloaded'}); await wait(2000)
await p.evaluate(()=>{const el=[...document.querySelectorAll('button')].find(b=>/start guided tour/i.test(b.innerText)); if(el) el.click()}); await wait(400); await p.keyboard.press('Escape'); await wait(300)
await p.evaluate(()=>{const el=document.querySelector('[data-tour="example-brief"]'); if(el) el.click()}); await wait(300)
await p.evaluate(()=>{const el=document.querySelector('[data-tour="analyse"]'); if(el) el.click()}); await wait(10000)
const token = await p.evaluate(()=>window.localStorage.getItem('briefready:owner:v1'))
const list = await post('/api/projects',{action:'list', owner_token: token})
const proj = (list.body.projects||[])[0]
const full = await post('/api/projects',{action:'get', project_id: proj.id, owner_token: token})
const project = full.body.project.project
const s1 = await post('/api/simulate',{project, change:'Let customers pay with UPI at checkout.'})
const s2 = await post('/api/simulate',{project, change:'Add customer reviews and star ratings on products.'})
await post('/api/scenarios',{action:'save',project_id:proj.id,name:'With UPI',change_text:'UPI',snapshot:s1.body.twin,impact:s1.body.impact,baseline_fingerprint:full.body.project.fingerprint})
await post('/api/scenarios',{action:'save',project_id:proj.id,name:'With reviews',change_text:'Reviews',snapshot:s2.body.twin,impact:s2.body.impact,baseline_fingerprint:full.body.project.fingerprint})
const before = await header()
await p.evaluate(()=>{const el=[...document.querySelectorAll('button')].find(b=>/^scenarios$/i.test((b.innerText||'').trim())); if(el) el.click()}); await wait(3500)
const clicked = await p.evaluate(()=>{ const el=[...document.querySelectorAll('.s-sheet button')].find(b=>/promote to the plan/i.test((b.innerText||'').trim())); if(el){el.click(); return true} return false })
await wait(7000)
console.log(JSON.stringify({ clicked, before, after: await header(), sheetOpen: await p.evaluate(()=>!!document.querySelector('.s-sheet')), notice: await p.evaluate(()=>{const m=document.body.innerText.match(/Scenario promoted[^\n]{0,90}/); return m&&m[0]}) }))
await b.close()
