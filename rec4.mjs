import puppeteer from 'puppeteer-core'
import fs from 'fs'


const b = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome',
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--hide-scrollbars', '--window-size=1450,960'],
  defaultViewport: null,
})
const p = await b.newPage()
await p.setViewport({ width: 1440, height: 900 })
const FRAMES = '/tmp/frames'
fs.rmSync(FRAMES, { recursive: true, force: true })
fs.mkdirSync(FRAMES, { recursive: true })
const client = await p.createCDPSession()
let frames = 0
const times = []
client.on('Page.screencastFrame', async (event) => {
  const name = `${FRAMES}/${String(frames).padStart(5, '0')}.jpg`
  times.push(event.metadata && event.metadata.timestamp ? event.metadata.timestamp : Date.now() / 1000)
  frames += 1
  try { fs.writeFileSync(name, Buffer.from(event.data, 'base64')) } catch (e) { /* disk */ }
  try { await client.send('Page.screencastFrameAck', { sessionId: event.sessionId }) } catch (e) { /* closed */ }
})
await client.send('Page.startScreencast', { format: 'jpeg', quality: 82, maxWidth: 1440, maxHeight: 900, everyNthFrame: 1 })

const t0 = Date.now()
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const log = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(1) + 's', ...a)
const click = async (re) => p.evaluate((src) => {
  const r = new RegExp(src, 'i')
  const el = [...document.querySelectorAll('button')].find((x) => r.test((x.innerText || '').trim()))
  if (el) { el.click(); return true }
  return false
}, re.source)
const until = async (test, tries = 30, gap = 400) => {
  for (let i = 0; i < tries; i += 1) {
    if (await p.evaluate(test)) return true
    await wait(gap)
  }
  return false
}

// Frames, not a screencast: one screenshot every 125 ms while the journey runs.
// It survives an interrupted stop and assembles into a steady video.

await p.evaluateOnNewDocument(() => { localStorage.setItem('briefready:tour:v1', JSON.stringify({ visited: true, completed: true })) })
await p.goto('http://127.0.0.1:8000/', { waitUntil: 'domcontentloaded' })
await wait(1200)

const BRIEF = 'E-commerce website with user authentication, product listings, shopping cart and checkout. Subscription payments with recurring billing for the monthly coffee box.'
await p.click('#brief-input')
await p.type('#brief-input', BRIEF, { delay: 12 })
await wait(900)
await click(/analyse brief/)
await until(() => Boolean(document.querySelector('.s-req')), 40, 400)
await wait(2200)
log('analysis')

await wait(1400)

await p.click('#change-input')
await p.type('#change-input', 'Add customer reviews with moderation', { delay: 24 })
await wait(600)
await click(/simulate impact/)
await until(() => /Baseline unchanged/i.test(document.body.innerText), 30, 400)
await wait(2000)
log('simulation one')

await click(/^Scenarios$/)
await until(() => Boolean(document.querySelector('#scenario-name')), 15, 300)
await p.type('#scenario-name', 'With reviews', { delay: 55 })
await wait(400)
await click(/save scenario/)
await until(() => /SAVED SCENARIOS · 1/i.test(document.body.innerText), 15, 300)
await wait(1100)
await p.evaluate(() => { const b = [...document.querySelectorAll('.s-sheet button')].find((x) => /^Close$/.test((x.innerText || '').trim())); if (b) b.click() })
await wait(800)
log('scenario one')

await p.evaluate(() => {
  const el = document.querySelector('#change-input')
  if (el) {
    const proto = el.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, 'Add a loyalty points programme')
    el.dispatchEvent(new Event('input', { bubbles: true }))
  }
})
await wait(700)
await click(/simulate impact/)
await until(() => /Baseline unchanged/i.test(document.body.innerText), 30, 400)
await wait(1600)
await click(/^Scenarios$/)
await until(() => Boolean(document.querySelector('#scenario-name')), 15, 300)
await p.type('#scenario-name', 'With loyalty points', { delay: 55 })
await wait(400)
await click(/save scenario/)
await until(() => /SAVED SCENARIOS · 2/i.test(document.body.innerText), 15, 300)
await wait(900)
log('scenario two')

await p.evaluate(() => { document.querySelectorAll('.s-sheet .proj-item input[type=checkbox]').forEach((c) => { if (!c.checked) c.click() }) })
await wait(700)
await click(/compare/i)
await until(() => Boolean(document.querySelector('.compare-table')), 20, 300)
await wait(1200)
await p.evaluate(() => { const t = document.querySelector('.compare-table'); if (t) t.scrollIntoView({ block: 'center' }) })
await wait(2400)
log('compare')
await p.evaluate(() => { const b = [...document.querySelectorAll('.s-sheet button')].find((x) => /^Close$/.test((x.innerText || '').trim())); if (b) b.click() })
await wait(900)

await p.evaluate(() => { const n = document.querySelectorAll('.s-req'); if (n[0]) n[0].click() })
await wait(1000)
await click(/could this be done another way/i)
await until(() => Boolean(document.querySelector('.adv-option')), 20, 400)
await p.evaluate(() => { const el = document.querySelector('.s-insp'); if (el) el.scrollTop = 250 })
await wait(3000)
log('advisor')

await click(/^Export$/)
await until(() => Boolean(document.querySelector('.bd-doc')), 20, 400)
await wait(1600)
// keep the document moving so the capture keeps producing frames while the
// client page is on screen
for (let step = 1; step <= 12; step += 1) {
  await p.evaluate((top) => { const el = document.querySelector('.bd-scroll'); if (el) el.scrollTop = top }, step * 90)
  await wait(450)
}
log('export')

await wait(800)
await client.send('Page.stopScreencast').catch(() => {})
fs.writeFileSync('/tmp/frames/times.json', JSON.stringify(times))
log('frames', frames)
await b.close()
