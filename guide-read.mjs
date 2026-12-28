import puppeteer from 'puppeteer-core'

const URL = 'https://briefready-scope-twin-1ccv.vercel.app/'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const log = (what, extra) => console.log(`${what}${extra !== undefined ? ' ' + JSON.stringify(extra) : ''}`)

for (const [w, h] of [[1280, 900], [390, 780]]) {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: { width: w, height: h } })
  const p = await b.newPage()
  await p.setCacheEnabled(false)
  await p.goto(URL, { waitUntil: 'domcontentloaded' })
  await wait(2200)
  await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /skip|explore on my own/i.test(n.innerText)); if (el) el.click() })
  await wait(600)
  const box = await p.evaluate(() => {
    const el = document.querySelector('[aria-label="Open the user guide"]') || [...document.querySelectorAll('button')].find((n) => /guide/i.test(n.getAttribute('aria-label') || n.innerText))
    if (!el) return null
    const r = el.getBoundingClientRect()
    return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }
  })
  log(`${w} guide button`, box)
  if (box) {
    await p.mouse.move(box.x, box.y); await wait(120)
    await p.mouse.down(); await wait(80); await p.mouse.up()
    await wait(1200)
  }
  const text = await p.evaluate(() => {
    const el = document.querySelector('.guide-drawer')
    return el ? el.innerText.replace(/\n{2,}/g, '\n').slice(0, 4000) : null
  })
  log(`${w} guide text`, { text })
  await p.screenshot({ path: `/tmp/guide-before-${w}.png` })
  await b.close()
}
