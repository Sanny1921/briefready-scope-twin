import puppeteer from 'puppeteer-core'
import fs from 'fs'
const LOG = '/tmp/prod5.log'
fs.writeFileSync(LOG, '')
const log = (...a) => { const l = a.join(' '); fs.appendFileSync(LOG, l + '\n'); console.log(l) }
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const URL = 'https://briefready-scope-twin-1ccv.vercel.app/'
const BRIEF = 'E-commerce website with user authentication, product listings, shopping cart and checkout. Subscription payments with recurring billing for the monthly coffee box.'
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage', '--hide-scrollbars'], defaultViewport: { width: 1440, height: 900 } })
const p = await b.newPage()
await p.evaluateOnNewDocument(() => localStorage.setItem('briefready:tour:v1', JSON.stringify({ visited: true, completed: true })))
await p.goto(URL, { waitUntil: 'domcontentloaded' })
await wait(1200)
await p.type('#brief-input', BRIEF)
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((x) => /analyse brief/i.test(x.innerText)); if (el) el.click() })
for (let i = 0; i < 70; i += 1) { if (await p.evaluate(() => document.querySelectorAll('.s-req').length > 0)) break; await wait(400) }
log('requirements:', await p.evaluate(() => document.querySelectorAll('.s-req').length))
await wait(3000)
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((x) => /^export$/i.test(x.innerText.trim())); if (el) el.click() })
for (let i = 0; i < 25; i += 1) { if (await p.evaluate(() => Boolean(document.querySelector('.bd-doc')))) break; await wait(300) }
log('export doc open:', await p.evaluate(() => Boolean(document.querySelector('.bd-doc'))))
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((x) => /create a share link/i.test(x.innerText)); if (el) el.click() })
let shareUrl = ''
for (let i = 0; i < 25; i += 1) { const u = await p.evaluate(() => { const m = document.body.innerText.match(/https?:\/\/\S+\/s\/[0-9a-z]+/i) || document.body.innerText.match(/\/s\/[0-9a-z]+/i); return m ? m[0] : '' }); if (u) { shareUrl = u; break } await wait(400) }
log('share link:', shareUrl)
await p.screenshot({ path: '/tmp/p5-export.png' })
if (shareUrl) {
  const p3 = await b.newPage()
  const full = shareUrl.startsWith('http') ? shareUrl : URL.replace(/\/$/, '') + shareUrl
  await p3.goto(full, { waitUntil: 'domcontentloaded' })
  await wait(3500)
  log('share page:', full, JSON.stringify(await p3.evaluate(() => ({ auth: document.querySelectorAll('input[type=email], input[type=password]').length, brief: /E-commerce website/i.test(document.body.innerText), head: document.body.innerText.slice(0, 220).replace(/\n+/g, ' | ') }))))
  await p3.screenshot({ path: '/tmp/p5-sharepage.png' })
}
await p.reload({ waitUntil: 'domcontentloaded' })
await wait(2500)
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((x) => /^projects$/i.test(x.innerText.trim())); if (el) el.click() })
await wait(2000)
log('projects modal:', await p.evaluate(() => { const m = document.querySelector('.s-sheet, .modal, [role=dialog]'); return m ? m.innerText.replace(/\n+/g, ' | ').slice(0, 400) : 'no modal' }))
log('buttons:', JSON.stringify(await p.evaluate(() => [...document.querySelectorAll('button')].map((x) => x.innerText.trim()).filter(Boolean).slice(0, 25))))
log('opened via:', await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((x) => /open|resume|view/i.test(x.innerText.trim())); if (el) { el.click(); return el.innerText.trim() } return 'none' }))
for (let i = 0; i < 40; i += 1) { if (await p.evaluate(() => document.querySelectorAll('.s-req').length > 0)) break; await wait(400) }
log('requirements after open:', await p.evaluate(() => document.querySelectorAll('.s-req').length))
await p.screenshot({ path: '/tmp/p5-reopened.png' })
await b.close()
log('done')
