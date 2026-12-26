import puppeteer from 'puppeteer-core'
import fs from 'fs'

fs.rmSync('/tmp/journey.webm', { force: true })
const b = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome',
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--hide-scrollbars', '--window-size=1450,960'],
  defaultViewport: null,
})
const p = await b.newPage()
await p.setViewport({ width: 1440, height: 900 })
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

await p.evaluateOnNewDocument(() => { localStorage.setItem('briefready:tour:v1', JSON.stringify({ visited: true, completed: true })) })
await p.goto('http://127.0.0.1:8000/', { waitUntil: 'domcontentloaded' })
await wait(1200)

const recorder = await p.screencast({ path: '/tmp/journey.webm', fps: 12 })
log('recording')

const BRIEF = 'E-commerce website with user authentication, product listings, shopping cart and checkout. Subscription payments with recurring billing for the monthly coffee box.'
await p.click('#brief-input')
await p.type('#brief-input', BRIEF, { delay: 8 })
await wait(900)
await click(/analyse brief/)
await until(() => Boolean(document.querySelector('.s-req')), 40, 400)
await wait(1800)
log('analysis')

await wait(1200)

await p.click('#change-input')
await p.type('#change-input', 'Add customer reviews with moderation', { delay: 18 })
await wait(500)
await click(/simulate impact/)
await until(() => /Baseline unchanged/i.test(document.body.innerText), 30, 400)
await wait(1600)
log('simulation one')

await click(/^Scenarios$/)
await until(() => Boolean(document.querySelector('#scenario-name')), 15, 300)
await p.type('#scenario-name', 'With reviews', { delay: 40 })
await wait(300)
await click(/save scenario/)
await until(() => /SAVED SCENARIOS · 1/i.test(document.body.innerText), 15, 300)
await wait(900)
await p.evaluate(() => { const b = [...document.querySelectorAll('.s-sheet button')].find((x) => /^Close$/.test((x.innerText || '').trim())); if (b) b.click() })
await wait(700)
log('scenario one')

await p.evaluate(() => {
  const el = document.querySelector('#change-input')
  if (el) {
    const proto = el.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, 'Add a loyalty points programme')
    el.dispatchEvent(new Event('input', { bubbles: true }))
  }
})
await wait(600)
await click(/simulate impact/)
await until(() => /Baseline unchanged/i.test(document.body.innerText), 30, 400)
await wait(1600)
await click(/^Scenarios$/)
await until(() => Boolean(document.querySelector('#scenario-name')), 15, 300)
await p.type('#scenario-name', 'With loyalty points', { delay: 40 })
await wait(300)
await click(/save scenario/)
await until(() => /SAVED SCENARIOS · 2/i.test(document.body.innerText), 15, 300)
await wait(800)
log('scenario two')

await p.evaluate(() => { document.querySelectorAll('.s-sheet .proj-item input[type=checkbox]').forEach((c) => { if (!c.checked) c.click() }) })
await wait(600)
await click(/compare/i)
await until(() => Boolean(document.querySelector('.compare-table')), 20, 300)
await wait(1200)
await p.evaluate(() => { const t = document.querySelector('.compare-table'); if (t) t.scrollIntoView({ block: 'center' }) })
await wait(2200)
log('compare')
await p.evaluate(() => { const b = [...document.querySelectorAll('.s-sheet button')].find((x) => /^Close$/.test((x.innerText || '').trim())); if (b) b.click() })
await wait(800)

await p.evaluate(() => { const n = document.querySelectorAll('.s-req'); if (n[0]) n[0].click() })
await wait(900)
await click(/could this be done another way/i)
await until(() => Boolean(document.querySelector('.adv-option')), 20, 400)
await p.evaluate(() => { const el = document.querySelector('.s-insp'); if (el) el.scrollTop = 250 })
await wait(2000)
log('advisor')

await click(/^Export$/)
await until(() => Boolean(document.querySelector('.bd-doc')), 20, 400)
await wait(1500)
await p.evaluate(() => { const el = document.querySelector('.bd-scroll'); if (el) el.scrollTop = 240 })
await wait(2000)
log('export')

await recorder.stop()
log('stopped')
await b.close()
