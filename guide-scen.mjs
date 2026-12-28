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
  await p.evaluate(() => document.querySelector('[aria-label="Open the user guide"]')?.click())
  await wait(1200)
  // collapse the first section, open the scenarios one, scroll it into view
  const state = await p.evaluate(() => {
    const heads = [...document.querySelectorAll('.guide-section-head')]
    const first = heads.find((n) => /The whole flow/i.test(n.innerText))
    if (first) first.click()
    return heads.map((n) => n.innerText.replace(/\s+/g, ' ').trim())
  })
  await wait(500)
  const opened = await p.evaluate(() => {
    const sec = [...document.querySelectorAll('.guide-section')].find((n) => /Keep, compare and promote/i.test(n.innerText))
    if (!sec) return null
    sec.querySelector('.guide-section-head')?.click()
    const body = document.querySelector('.guide-drawer-body')
    if (body) body.scrollTop = sec.offsetTop - 10
    return sec.innerText.replace(/\n{2,}/g, '\n').slice(0, 1000)
  })
  await wait(600)
  await p.evaluate(() => {
    const sec = [...document.querySelectorAll('.guide-section')].find((n) => /Keep, compare and promote/i.test(n.innerText))
    const body = document.querySelector('.guide-drawer-body')
    if (sec && body) body.scrollTop = sec.offsetTop - 10
  })
  await wait(400)
  const visible = await p.evaluate(() => {
    const sec = [...document.querySelectorAll('.guide-section')].find((n) => /Keep, compare and promote/i.test(n.innerText))
    const r = sec && sec.getBoundingClientRect()
    return { top: r ? Math.round(r.top) : null, bottom: r ? Math.round(r.bottom) : null, vh: window.innerHeight }
  })
  log(`${w} scenarios open`, { state, visible, text: opened })
  await p.screenshot({ path: `/tmp/guide-scen-${w}.png` })
  await b.close()
}
