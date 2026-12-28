import puppeteer from 'puppeteer-core'
const URL = 'https://briefready-scope-twin-1ccv.vercel.app/'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: { width: 1280, height: 900 } })
const p = await b.newPage()
await p.setCacheEnabled(false)
await p.goto(URL, { waitUntil: 'domcontentloaded' })
await wait(2000)
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /start guided tour/i.test(n.innerText)); if (el) el.click() })
await wait(2500)
await p.screenshot({ path: '/tmp/pointer-1280.png' })
console.log('shot', await p.evaluate(() => {
  const dot = document.querySelector('.guide-pointer')
  const r = dot && dot.getBoundingClientRect()
  const btn = document.querySelector('[data-tour="analyse"]').getBoundingClientRect()
  return { dot: r ? { x: Math.round(r.left), y: Math.round(r.top) } : null, buttonLeft: Math.round(btn.left), buttonTop: Math.round(btn.top) }
}))
await b.close()
