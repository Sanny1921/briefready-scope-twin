import puppeteer from 'puppeteer-core'
import fs from 'fs'
const LOG = '/tmp/prod3.log'
fs.writeFileSync(LOG, '')
const log = (...a) => { const l = a.join(' '); fs.appendFileSync(LOG, l + '\n'); console.log(l) }
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const URL = 'https://briefready-scope-twin-1ccv.vercel.app/'
const TOKEN = '6683ac8a776de2a2a86998db927b883f'
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage', '--hide-scrollbars'], defaultViewport: { width: 1440, height: 900 } })
const p = await b.newPage()
p.on('response', async (r) => { if (!r.url().includes('/api/')) return; try { const t = await r.text(); if (/scenario|error/i.test(t)) log('RESP', r.status(), r.url().split('/api/')[1], t.slice(0, 200)) } catch (e) {} })
await p.evaluateOnNewDocument(() => localStorage.setItem('briefready:tour:v1', JSON.stringify({ visited: true, completed: true })))
await p.evaluateOnNewDocument(`localStorage.setItem('briefready:owner:v1', '${TOKEN}')`)
await p.goto(URL, { waitUntil: 'domcontentloaded' })
await wait(3000)
log('projects chip:', await p.evaluate(() => (document.body.innerText.match(/Projects · (\d+)/) || [])[1] || 'none'))
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((x) => /^projects$/i.test(x.innerText.trim())); if (el) el.click() })
await wait(2000)
log('panel text:', await p.evaluate(() => document.body.innerText.replace(/\n+/g, ' | ').slice(0, 420)))
await p.screenshot({ path: '/tmp/p3-1-projects.png' })
const opened = await p.evaluate(() => { const el = [...document.querySelectorAll('button, a')].find((x) => /^open$/i.test(x.innerText.trim())); if (el) { el.click(); return true } return false })
log('clicked open:', opened)
for (let i = 0; i < 40; i += 1) { if (await p.evaluate(() => document.querySelectorAll('.s-req').length > 0)) break; await wait(500) }
log('requirements after opening the saved project:', await p.evaluate(() => document.querySelectorAll('.s-req').length))
await p.screenshot({ path: '/tmp/p3-2-opened.png' })

// scenario: real keystrokes
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((x) => /^scenarios$/i.test(x.innerText.trim())); if (el) el.click() })
for (let i = 0; i < 20; i += 1) { if (await p.evaluate(() => Boolean(document.querySelector('#scenario-name')))) break; await wait(400) }
await p.click('#scenario-name').catch(() => {})
await p.type('#scenario-name', 'Live check', { delay: 25 })
await wait(400)
log('save button disabled?', await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((x) => /save scenario/i.test(x.innerText)); return el ? el.disabled : 'no button' }))
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((x) => /save scenario/i.test(x.innerText)); if (el) el.click() })
let sc = 0
for (let i = 0; i < 30; i += 1) { const n = await p.evaluate(() => (document.body.innerText.match(/SAVED SCENARIOS · (\d+)/i) || [])[1]); if (n) { sc = Number(n); break } await wait(400) }
log('saved scenarios in sheet:', sc)
await p.screenshot({ path: '/tmp/p3-3-scenario.png' })
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((x) => /^close$/i.test(x.innerText.trim())); if (el) el.click() })
await wait(600)

// export + share link
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((x) => /^export$/i.test(x.innerText.trim())); if (el) el.click() })
for (let i = 0; i < 30; i += 1) { if (await p.evaluate(() => Boolean(document.querySelector('.bd-doc')))) break; await wait(400) }
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((x) => /create a share link/i.test(x.innerText)); if (el) el.click() })
let shareUrl = ''
for (let i = 0; i < 30; i += 1) { const u = await p.evaluate(() => { const m = document.body.innerText.match(/https?:\/\/\S+\/s\/[0-9a-z]+/i) || document.body.innerText.match(/\/s\/[0-9a-z]+/i); return m ? m[0] : '' }); if (u) { shareUrl = u; break } await wait(400) }
log('share link:', shareUrl)
fs.writeFileSync('/tmp/share3.json', JSON.stringify({ shareUrl }))
if (shareUrl) {
  const p3 = await b.newPage()
  const full = shareUrl.startsWith('http') ? shareUrl : URL.replace(/\/$/, '') + shareUrl
  await p3.goto(full, { waitUntil: 'domcontentloaded' })
  await wait(3500)
  log('share page:', full, JSON.stringify(await p3.evaluate(() => ({ auth: document.querySelectorAll('input[type=email], input[type=password]').length, brief: /E-commerce website/i.test(document.body.innerText), head: document.body.innerText.slice(0, 200).replace(/\n+/g, ' | ') }))))
  await p3.screenshot({ path: '/tmp/p3-4-sharepage.png' })
}
await b.close()
log('done')
