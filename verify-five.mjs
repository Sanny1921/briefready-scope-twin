import puppeteer from 'puppeteer-core'
const URL = 'https://briefready-scope-twin-1ccv.vercel.app/'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: { width: 1280, height: 900 } })

const p = await b.newPage()
await p.setCacheEnabled(false)
await p.goto(URL, { waitUntil: 'domcontentloaded' })
await wait(2200)
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /explore on my own|skip/i.test(n.innerText)); if (el) el.click() })
await wait(500)
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /use example brief/i.test(n.innerText)); if (el) el.click() })
await wait(500)
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /analyse brief/i.test(n.innerText)); if (el) el.click() })
await p.waitForSelector('.s-canvas', { timeout: 90000 }).catch(() => {})
await wait(3000)

// New brief in the desktop header
const header = await p.evaluate(() => {
  const btn = [...document.querySelectorAll('.s-top-actions button')].find((n) => /new brief/i.test(n.innerText))
  const r = btn ? btn.getBoundingClientRect() : null
  return { present: Boolean(btn), visible: r ? r.width > 0 && r.height > 0 : false, label: btn ? btn.innerText.trim() : null }
})
console.log('new brief desktop', JSON.stringify(header))

// the rate field refuses a negative entry and keeps the cost sane
const before = await p.evaluate(() => {
  const el = document.querySelector('.s-foot-rate input') || document.querySelector('.s-rate input')
  const cost = document.querySelector('.s-foot-cost-value')
  el.setAttribute('data-probe', 'rate')
  const r = el.getBoundingClientRect()
  return { value: el.value, cost: cost ? cost.innerText : null, x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }
})
await p.evaluate(() => { const el = document.querySelector('[data-probe="rate"]'); el.focus(); el.select() })
await wait(200)
await p.keyboard.press('Backspace')
await wait(150)
await p.type('[data-probe="rate"]', '-100', { delay: 60 })
await wait(700)
const after = await p.evaluate(() => {
  const el = document.querySelector('[data-probe="rate"]')
  const note = document.querySelector('.s-rate-note')
  const cost = document.querySelector('.s-foot-cost-value')
  return { value: el.value, note: note ? note.innerText : null, cost: cost ? cost.innerText : null, invalid: el.getAttribute('aria-invalid') }
})
console.log('rate', JSON.stringify({ before, after }))
await p.screenshot({ path: '/tmp/rate-guard-1280.png' })
await p.close()

// the projects button has a name at 320, and New brief stays out of the phone header
const q = await b.newPage()
await q.setViewport({ width: 320, height: 720 })
await q.goto(URL, { waitUntil: 'domcontentloaded' })
await wait(2200)
await q.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /explore on my own|skip/i.test(n.innerText)); if (el) el.click() })
await wait(500)
const phone = await q.evaluate(() => {
  const folder = document.querySelector('.s-menu-wrap .s-nav-btn[aria-haspopup="menu"]:not(.s-nav-icon)')
  const nb = [...document.querySelectorAll('.s-top-actions button')].find((n) => /new brief/i.test(n.innerText))
  const r = nb ? nb.getBoundingClientRect() : null
  return { folderName: folder ? folder.getAttribute('aria-label') : null, newBriefVisible: r ? r.width > 0 : false }
})
console.log('phone', JSON.stringify(phone))
await q.screenshot({ path: '/tmp/phone-header.png' })
await b.close()
