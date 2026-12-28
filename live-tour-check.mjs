import puppeteer from 'puppeteer-core'
const URL = 'https://briefready-scope-twin-1ccv.vercel.app/'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: { width: 1280, height: 900 } })
const p = await b.newPage()
await p.setCacheEnabled(false)
await p.goto(URL, { waitUntil: 'domcontentloaded' })
await wait(2200)
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /skip|explore on my own/i.test(n.innerText)); if (el) el.click() })
await wait(600)
await p.evaluate(() => document.querySelector('[aria-label="Open the user guide"]')?.click())
await wait(900)
const guide = await p.evaluate(() => {
  const drawer = document.querySelector('.guide-drawer')
  return {
    guideOpen: !!drawer,
    tourLine: (document.querySelector('.guide-drawer-tour-text') || {}).innerText?.replace(/\s+/g, ' ').slice(0, 90) || null,
    sections: [...document.querySelectorAll('.guide-section-head')].length,
  }
})
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /start guided tour/i.test(n.innerText)); if (el) el.click() })
await wait(2500)
const tour = await p.evaluate(() => {
  const card = document.querySelector('.guide-card')
  const dots = document.querySelectorAll('.guide-dots span, [class*="guide-dot"]').length
  return {
    card: card ? card.innerText.replace(/\s+/g, ' ').slice(0, 140) : null,
    counter: (document.body.innerText.match(/\b\d+ of \d+\b/) || [null])[0],
    dots,
    pointer: !!document.querySelector('.guide-pointer'),
    ring: document.querySelectorAll('.guide-spot-ring').length,
  }
})
console.log(JSON.stringify({ guide, tour }, null, 1))
await p.screenshot({ path: '/tmp/live-tour-1280.png' })
await b.close()
