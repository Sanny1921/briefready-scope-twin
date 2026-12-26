import puppeteer from 'puppeteer-core'
const b = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome',
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--hide-scrollbars', '--window-size=1450,1470'],
  defaultViewport: null,
})
const p = await b.newPage()
await p.setViewport({ width: 1440, height: 1400 })
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const log = (...a) => console.log(...a)
const click = async (re) => p.evaluate((src) => {
  const r = new RegExp(src, 'i')
  const el = [...document.querySelectorAll('button')].find((x) => r.test((x.innerText || '').trim()))
  if (el) { el.click(); return true }
  return false
}, re.source)
const typeInto = async (sel, v) => p.evaluate((s, val) => {
  const el = document.querySelector(s)
  if (!el) return false
  const proto = el.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype
  Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, val)
  el.dispatchEvent(new Event('input', { bubbles: true }))
  return true
}, sel, v)

await p.evaluateOnNewDocument(() => { localStorage.setItem('briefready:tour:v1', JSON.stringify({ visited: true, completed: true })) })
await p.goto('http://127.0.0.1:8000/', { waitUntil: 'domcontentloaded' })
await wait(1200)
await typeInto('#brief-input', 'E-commerce website with user authentication, product listings, shopping cart and checkout. Subscription payments with recurring billing for the monthly coffee box.')
await wait(300)
await click(/analyse brief/)
await wait(13000)

// module 2: the explorer, on a different requirement from the provenance shot
await p.evaluate(() => { const n = document.querySelectorAll('.s-req'); if (n[3]) n[3].click() })
await wait(1000)
log('02 title:', await p.evaluate(() => document.querySelector('.s-insp-title')?.innerText))
await p.screenshot({ path: '/tmp/shots/02-requirements.png' })

// module 10: the advisor, with nothing else open in the inspector
await p.evaluate(() => { const n = document.querySelectorAll('.s-req'); if (n[0]) n[0].click() })
await wait(900)
const opened = await click(/could this be done another way/i)
await wait(4000)
const panel = await p.evaluate(() => {
  const a = document.querySelector('.adv')
  return a ? a.innerText.replace(/\n+/g, ' | ') : 'NO ADVISOR PANEL'
})
log('opened button:', opened)
log('panel:', panel.slice(0, 700))
log('alternatives in panel:', await p.evaluate(() => document.querySelectorAll('.adv-option').length))
// show the top of the panel: necessity, criticality, removal, first alternative
await p.evaluate(() => {
  const el = document.querySelector('.s-insp')
  if (el) el.scrollTop = 260
})
await wait(500)
await p.screenshot({ path: '/tmp/shots/10-advisor.png' })
log('visible text check:', await p.evaluate(() => {
  const t = document.body.innerText
  return {
    needed: /IS IT NEEDED/i.test(t),
    critical: /HOW CRITICAL/i.test(t),
    remove: /IF YOU REMOVE IT/i.test(t),
    alternative: /Magic-link sign-in/i.test(t),
    advantages: /No password to store, reset or leak/i.test(t),
    privacy: /Privacy:/i.test(t),
  }
}))
await b.close()
