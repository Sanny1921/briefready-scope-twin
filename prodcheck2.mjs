import puppeteer from 'puppeteer-core'
import fs from 'fs'
const LOG = '/tmp/prod2.log'
fs.writeFileSync(LOG, '')
const log = (...a) => { const l = a.join(' '); fs.appendFileSync(LOG, l + '\n'); console.log(l) }
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const URL = 'https://briefready-scope-twin-1ccv.vercel.app/'
const BRIEF = 'E-commerce website with user authentication, product listings, shopping cart and checkout. Subscription payments with recurring billing for the monthly coffee box.'
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage', '--hide-scrollbars'], defaultViewport: { width: 1440, height: 900 } })
const p = await b.newPage()
let saved = null
p.on('response', async (r) => {
  if (!r.url().includes('/api/projects')) return
  try {
    const t = await r.text()
    if (/"project_id"/.test(t)) { saved = JSON.parse(t); log('SAVE RESP', r.status(), t.slice(0, 160)) }
    else if (r.status() >= 400) log('ERR RESP', r.status(), t.slice(0, 200))
  } catch (e) {}
})
await p.evaluateOnNewDocument(() => localStorage.setItem('briefready:tour:v1', JSON.stringify({ visited: true, completed: true })))
await p.goto(URL, { waitUntil: 'domcontentloaded' })
await wait(1500)
await p.type('#brief-input', BRIEF)
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((x) => /analyse brief/i.test(x.innerText)); if (el) el.click() })
for (let i = 0; i < 80; i += 1) { if (await p.evaluate(() => document.querySelectorAll('.s-req').length > 0)) break; await wait(500) }
log('requirements on screen:', await p.evaluate(() => document.querySelectorAll('.s-req').length))
for (let i = 0; i < 60 && !saved; i += 1) await wait(500)
log('cloud save:', saved ? JSON.stringify({ project_id: saved.project_id, existed: saved.existed }) : 'NONE')
const token = await p.evaluate(() => localStorage.getItem('briefready:owner:v1'))
log('owner token:', token)
await p.screenshot({ path: '/tmp/p2-1-analysed.png' })

// scenario
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((x) => /^scenarios$/i.test(x.innerText.trim())); if (el) el.click() })
for (let i = 0; i < 20; i += 1) { if (await p.evaluate(() => Boolean(document.querySelector('.s-sheet')))) break; await wait(400) }
log('sheet says not saved:', await p.evaluate(() => /not saved on the server yet/i.test(document.body.innerText)))
await p.evaluate(() => { const el = document.querySelector('#scenario-name'); if (!el) return false; const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set; s.call(el, 'Live check'); el.dispatchEvent(new Event('input', { bubbles: true })); return true })
await wait(300)
await p.evaluate(() => { const el = [...document.querySelectorAll('.s-sheet button')].find((x) => /save scenario/i.test(x.innerText)); if (el) el.click() })
let savedScenario = false
for (let i = 0; i < 30; i += 1) { if (await p.evaluate(() => /SAVED SCENARIOS · 1/i.test(document.body.innerText))) { savedScenario = true; break } await wait(400) }
log('scenario saved:', savedScenario)
await p.screenshot({ path: '/tmp/p2-2-scenario.png' })

// reload
await p.reload({ waitUntil: 'domcontentloaded' })
await wait(2500)
const restored = await p.evaluate(() => document.querySelectorAll('.s-req').length)
log('after reload, requirements:', restored)
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((x) => /^scenarios$/i.test(x.innerText.trim())); if (el) el.click() })
for (let i = 0; i < 20; i += 1) { if (await p.evaluate(() => Boolean(document.querySelector('.s-sheet')))) break; await wait(400) }
log('after reload, saved scenarios:', await p.evaluate(() => (document.body.innerText.match(/SAVED SCENARIOS · (\d+)/i) || [])[1] || 'none'))
await p.screenshot({ path: '/tmp/p2-3-after-reload.png' })
await p.evaluate(() => { const el = [...document.querySelectorAll('.s-sheet button')].find((x) => /^close$/i.test(x.innerText.trim())); if (el) el.click() })
await wait(500)

// export + share
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((x) => /^export$/i.test(x.innerText.trim())); if (el) el.click() })
for (let i = 0; i < 30; i += 1) { if (await p.evaluate(() => Boolean(document.querySelector('.bd-doc')))) break; await wait(400) }
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((x) => /create a share link/i.test(x.innerText)); if (el) el.click() })
let shareUrl = ''
for (let i = 0; i < 30; i += 1) { const u = await p.evaluate(() => { const m = document.body.innerText.match(/https?:\/\/\S+\/s\/[0-9a-z]+/i) || document.body.innerText.match(/\/s\/[0-9a-z]+/i); return m ? m[0] : '' }); if (u) { shareUrl = u; break } await wait(400) }
log('share link:', shareUrl)
await p.screenshot({ path: '/tmp/p2-4-share.png' })
fs.writeFileSync('/tmp/share.json', JSON.stringify({ token, shareUrl, projectId: saved?.project_id || '' }))

// second machine: same token, no local cache
const p2 = await b.newPage()
await p2.evaluateOnNewDocument(() => localStorage.setItem('briefready:tour:v1', JSON.stringify({ visited: true, completed: true })))
await p2.evaluateOnNewDocument(`localStorage.setItem('briefready:owner:v1', '${token}')`)
await p2.goto(URL, { waitUntil: 'domcontentloaded' })
await wait(3000)
log('second machine projects:', await p2.evaluate(() => (document.body.innerText.match(/Projects · (\d+)/) || [])[1] || 'none'))
await p2.evaluate(() => { const el = [...document.querySelectorAll('button')].find((x) => /^projects$/i.test(x.innerText.trim())); if (el) el.click() })
await wait(1500)
log('second machine panel:', await p2.evaluate(() => (document.body.innerText.match(/PROJECTS[\s\S]{0,180}/i) || [''])[0].replace(/\n+/g, ' | ')))
await p2.screenshot({ path: '/tmp/p2-5-second-machine.png' })

// the share page, in a browser that has never seen the app
if (shareUrl) {
  const p3 = await b.newPage()
  const full = shareUrl.startsWith('http') ? shareUrl : URL.replace(/\/$/, '') + shareUrl
  await p3.goto(full, { waitUntil: 'domcontentloaded' })
  await wait(3000)
  log('share page:', full, JSON.stringify(await p3.evaluate(() => ({ auth: document.querySelectorAll('input[type=email], input[type=password]').length, brief: /E-commerce website/i.test(document.body.innerText), head: document.body.innerText.slice(0, 160).replace(/\n+/g, ' | ') }))))
  await p3.screenshot({ path: '/tmp/p2-6-share-page.png' })
}
await b.close()
log('done')
