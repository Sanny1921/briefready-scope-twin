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
await wait(800)
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /start guided tour/i.test(n.innerText)); if (el) el.click() })
for (const ms of [800, 2000, 4000]) {
  await wait(ms)
  console.log(ms, JSON.stringify(await p.evaluate(() => {
    const section = document.querySelector('[data-tour="brief-section"]')
    const r = section && section.getBoundingClientRect()
    return {
      section: r ? { top: Math.round(r.top), height: Math.round(r.height) } : null,
      spot: !!document.querySelector('.guide-spot'),
      holes: document.querySelectorAll('.guide-spot-hole').length,
      rings: document.querySelectorAll('.guide-spot-ring').length,
      card: (() => { const c = document.querySelector('.guide-card'); const cr = c && c.getBoundingClientRect(); return cr ? { top: Math.round(cr.top), left: Math.round(cr.left) } : null })(),
    }
  })))
}
await b.close()
