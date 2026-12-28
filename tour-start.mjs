import puppeteer from 'puppeteer-core'
const URL = 'https://briefready-scope-twin-1ccv.vercel.app/'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: { width: 1280, height: 900 } })
const p = await b.newPage()
await p.setCacheEnabled(false)
await p.goto(URL, { waitUntil: 'domcontentloaded' })
await p.evaluate(() => window.localStorage.clear())
await p.reload({ waitUntil: 'domcontentloaded' })
await wait(2200)
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /explore on my own|skip/i.test(n.innerText)); if (el) el.click() })
await wait(600)
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /use example brief/i.test(n.innerText)); if (el) el.click() })
await wait(500)
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /analyse brief/i.test(n.innerText)); if (el) el.click() })
await p.waitForSelector('.s-canvas', { timeout: 90000 }).catch(() => {})
await wait(2500)
const hasCanvas = await p.evaluate(() => Boolean(document.querySelector('.s-canvas')))
console.log('analysed', hasCanvas)

// start the tour from the guide, with a brief already analysed
const opened = await p.evaluate(() => {
  const btn = [...document.querySelectorAll('button')].find((n) => /guide/i.test(n.innerText) || /guide/i.test(n.getAttribute('aria-label') || ''))
  if (!btn) return false
  btn.click()
  return true
})
await wait(700)
const started = await p.evaluate(() => {
  const btn = [...document.querySelectorAll('.guide-drawer button, .guide-drawer-backdrop button')].find((n) => /start the tour/i.test(n.innerText))
  if (!btn) return false
  btn.click()
  return true
})
await wait(1400)
const first = await p.evaluate(() => {
  const e = document.querySelector('.guide-eyebrow')
  const t = document.querySelector('.guide-title')
  return { eyebrow: e ? e.innerText : null, title: t ? t.innerText : null, wait: document.body.innerText.includes('Waiting for you') }
})
console.log('opened', opened, 'started', started, 'first step', JSON.stringify(first))
await p.screenshot({ path: '/tmp/tour-start-1280.png' })

const skipped = await p.evaluate(() => {
  const btn = [...document.querySelectorAll('button')].find((n) => /skip this step/i.test(n.innerText))
  if (!btn) return false
  btn.click()
  return true
})
await wait(1600)
const second = await p.evaluate(() => {
  const e = document.querySelector('.guide-eyebrow')
  const t = document.querySelector('.guide-title')
  return { eyebrow: e ? e.innerText : null, title: t ? t.innerText : null }
})
console.log('skipped', skipped, 'next step', JSON.stringify(second))
await p.screenshot({ path: '/tmp/tour-skip-1280.png' })
await b.close()
