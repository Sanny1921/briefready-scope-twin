import puppeteer from 'puppeteer-core'
const OUT = '/tmp/shots'
const b = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome',
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--hide-scrollbars', '--window-size=1450,1310'],
  defaultViewport: null,
})
const p = await b.newPage()
await p.setViewport({ width: 1440, height: 1250 })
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
await wait(12000)

// module 4: the estimate and the rate control, at a height that shows the whole footer
await p.evaluate(() => {
  const el = document.querySelector('.s-foot-rate input')
  if (el) {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(el, '1500')
    el.dispatchEvent(new Event('input', { bubbles: true }))
  }
})
await wait(600)
await p.screenshot({ path: `${OUT}/04-effort.png` })
log('04 foot:', await p.evaluate(() => document.querySelector('.s-rail-foot')?.innerText.replace(/\n+/g, ' | ')))

// module 7: add-ons, with two add-ons actually added and simulated
await click(/^Add-ons$/)
await wait(1500)
const input = await p.evaluate(() => !!document.querySelector('.s-sheet input[type=text], .s-sheet .s-input'))
log('addons input?', input)
await typeInto('.s-sheet .s-input', 'Customers can pay with UPI')
await wait(300)
await click(/^Add$/)
await wait(1500)
await typeInto('.s-sheet .s-input', 'Send an SMS when the order is ready')
await wait(300)
await click(/^Add$/)
await wait(1500)
log('sheet after adds:', await p.evaluate(() => document.querySelector('.s-sheet-body')?.innerText.slice(0, 400).replace(/\n+/g, ' | ')))
await click(/simulate|run/i)
await wait(5000)
log('sheet after run:', await p.evaluate(() => document.querySelector('.s-sheet-body')?.innerText.slice(0, 500).replace(/\n+/g, ' | ')))
await p.screenshot({ path: `${OUT}/07-addons.png` })
await b.close()
