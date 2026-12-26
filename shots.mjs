import puppeteer from 'puppeteer-core'
import fs from 'fs'
const OUT = '/tmp/shots'
fs.rmSync(OUT, { recursive: true, force: true })
fs.mkdirSync(OUT, { recursive: true })
const b = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome',
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--hide-scrollbars', '--window-size=1450,1060'],
  defaultViewport: null,
})
const p = await b.newPage()
await p.setViewport({ width: 1440, height: 1000 })
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const log = (...a) => console.log(...a)
const click = async (re) =>
  p.evaluate((src) => {
    const r = new RegExp(src, 'i')
    const el = [...document.querySelectorAll('button')].find((x) => r.test((x.innerText || '').trim()))
    if (el) { el.click(); return true }
    return false
  }, re.source)
const typeInto = async (sel, v) =>
  p.evaluate((s, val) => {
    const el = document.querySelector(s)
    if (!el) return false
    const proto = el.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, val)
    el.dispatchEvent(new Event('input', { bubbles: true }))
    return true
  }, sel, v)
const shot = async (name) => { await p.screenshot({ path: `${OUT}/${name}` }); log('shot', name) }
const scroller = async (sel, top) => p.evaluate((s, t) => { const el = document.querySelector(s); if (el) { el.scrollTop = t; return el.scrollTop } return -1 }, sel, top)

await p.evaluateOnNewDocument(() => { localStorage.setItem('briefready:tour:v1', JSON.stringify({ visited: true, completed: true })) })
// The rules pass finishes in well under a second locally, so the intake screen
// would be gone before a screenshot. Hold the real request for four seconds so
// the pipeline is captured doing its work; nothing about the response changes.
await p.setRequestInterception(true)
p.on('request', (req) => {
  if (req.url().endsWith('/api/analyze')) setTimeout(() => req.continue().catch(() => {}), 4000)
  else req.continue().catch(() => {})
})
await p.goto('http://127.0.0.1:8000/', { waitUntil: 'domcontentloaded' })
await wait(1200)

const BRIEF = 'E-commerce website with user authentication, product listings, shopping cart and checkout. Subscription payments with recurring billing for the monthly coffee box.'
await typeInto('#brief-input', BRIEF)
await wait(300)
await click(/analyse brief/)
await wait(1600)
await shot('01-brief.png')
await wait(14000)
log('analysed:', await p.evaluate(() => document.querySelector('.s-stage-metrics')?.innerText))
// module 2: the requirement list with a line open, so the explorer shows the
// status, the confidence and the quoted evidence, not only coloured dots
await p.evaluate(() => { const n = document.querySelectorAll('.s-req'); if (n[0]) n[0].click() })
await wait(900)
await shot('02-requirements.png')
// module 3: the graph on its own, with nothing selected
await click(/clear selection/i)
await wait(800)
await shot('03-graph.png')

await p.evaluate(() => {
  const el = document.querySelector('.s-foot-rate input')
  if (el) {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(el, '1500')
    el.dispatchEvent(new Event('input', { bubbles: true }))
  }
})
await wait(500)
await shot('04-effort.png')

await p.evaluate(() => { const n = document.querySelectorAll('.s-req'); if (n[0]) n[0].click() })
await wait(900)
await scroller('.s-insp', 330)
await wait(500)
await shot('05-provenance.png')

await typeInto('#change-input', 'Add customer reviews with moderation')
await wait(300)
await click(/simulate impact/)
await wait(7000)
await scroller('.s-insp', 0)
await wait(400)
await shot('06-scope-twin.png')

await click(/^Add-ons$/)
await wait(1500)
await p.evaluate(() => {
  const btns = [...document.querySelectorAll('.s-sheet button')]
  const t = btns.find((x) => /simulate|apply|add all/i.test((x.innerText || '').trim()))
  if (t) t.click()
})
await wait(6000)
await shot('07-addons.png')
await p.evaluate(() => { const b = [...document.querySelectorAll('.s-sheet button')].find((x) => /^Close$/.test((x.innerText || '').trim())); if (b) b.click() })
await wait(700)

await click(/^Scenarios$/)
await wait(1500)
await typeInto('#scenario-name', 'With reviews')
await wait(200)
await click(/save scenario/)
await wait(2200)
await p.evaluate(() => { const b = [...document.querySelectorAll('.s-sheet button')].find((x) => /^Close$/.test((x.innerText || '').trim())); if (b) b.click() })
await wait(600)
await typeInto('#change-input', 'Add a loyalty points programme')
await wait(300)
await click(/simulate impact/)
await wait(6000)
await click(/^Scenarios$/)
await wait(1500)
await typeInto('#scenario-name', 'With loyalty points')
await wait(200)
await click(/save scenario/)
await wait(2200)
await p.evaluate(() => { document.querySelectorAll('.s-sheet .proj-item input[type=checkbox]').forEach((c) => { if (!c.checked) c.click() }) })
await wait(400)
await click(/compare/i)
await wait(2500)
await shot('09-scenarios.png')
await p.evaluate(() => { const b = [...document.querySelectorAll('.s-sheet button')].find((x) => /^Close$/.test((x.innerText || '').trim())); if (b) b.click() })
await wait(700)

await p.evaluate(() => { const n = document.querySelectorAll('.s-req'); if (n[0]) n[0].click() })
await wait(900)
await click(/could this be done another way/i)
await wait(3000)
await scroller('.s-insp', 900)
await wait(500)
await shot('10-advisor.png')

await click(/^Export$/)
await wait(3500)
await shot('11-export.png')
await p.evaluate(() => { const b = [...document.querySelectorAll('.s-sheet button')].find((x) => /^Close$/.test((x.innerText || '').trim())); if (b) b.click() })
await wait(600)

await click(/^Projects/)
await wait(1800)
await shot('08-projects.png')
log('projects:', await p.evaluate(() => document.querySelector('.s-sheet-body')?.innerText.slice(0, 200).replace(/\n+/g, ' | ')))
await b.close()
