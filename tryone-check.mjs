import puppeteer from 'puppeteer-core'

const URL = 'https://briefready-scope-twin-1ccv.vercel.app/'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const log = (w, e) => console.log(`${w}${e !== undefined ? ' ' + JSON.stringify(e) : ''}`)

const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: { width: 390, height: 780 } })
const p = await b.newPage()
await p.setCacheEnabled(false)
await p.goto(URL, { waitUntil: 'domcontentloaded' })
await wait(2000)
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /skip|explore on my own/i.test(n.innerText)); if (el) el.click() })
await wait(500)
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /use example brief/i.test(n.innerText)); if (el) el.click() })
await wait(400)
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /analyse brief/i.test(n.innerText)); if (el) el.click() })
await p.waitForSelector('.react-flow__node', { timeout: 60000 }).catch(() => {})
await wait(2500)

const info = await p.evaluate(() => {
  const el = [...document.querySelectorAll('button')].find((n) => /try one/i.test(n.innerText))
  if (!el) return null
  el.scrollIntoView({ block: 'center' })
  const r = el.getBoundingClientRect()
  return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), top: Math.round(r.top), w: Math.round(r.width) }
})
log('button', info)
await wait(1200)
if (info) {
  await p.mouse.move(info.x, info.y)
  await wait(90)
  await p.mouse.down()
  await wait(70)
  await p.mouse.up()
}
await wait(1400)

const state = await p.evaluate(() => {
  const pop = document.querySelector('.s-tryone-pop')
  const btn = [...document.querySelectorAll('button')].find((n) => /try one/i.test(n.innerText))
  if (!pop) return { open: false, expanded: btn ? btn.getAttribute('aria-expanded') : null }
  const r = pop.getBoundingClientRect()
  const items = [...pop.querySelectorAll('.s-tryone-item')].map((n) => {
    const ir = n.getBoundingClientRect()
    return { text: n.innerText.slice(0, 28), inside: ir.top >= 0 && ir.bottom <= window.innerHeight && ir.left >= 0 && ir.right <= window.innerWidth }
  })
  return {
    open: true,
    pop: { left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), bottom: Math.round(r.bottom), scrolls: pop.scrollHeight > pop.clientHeight + 2 },
    count: items.length,
    allInside: items.every((i) => i.inside),
    items,
    vw: window.innerWidth,
    vh: window.innerHeight,
  }
})
log('tryone at 390', state)
await p.screenshot({ path: '/tmp/tryone-390.png' })
await b.close()
