import puppeteer from 'puppeteer-core'

const URL = 'https://briefready-scope-twin-1ccv.vercel.app/'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const log = (what, extra) => console.log(`${new Date().toISOString().slice(11, 23)} ${what}${extra !== undefined ? ' ' + JSON.stringify(extra) : ''}`)

const JOINED = /([a-z]{2,})([A-Z][a-z])|(\dh)(\d)|([a-z])(\d+ links)|(saves[\s\S]{0,24}h)(\d)/

const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: { width: 1280, height: 800 } })
const p = await b.newPage()
await p.setCacheEnabled(false)
await p.goto(URL, { waitUntil: 'domcontentloaded' })
await wait(2000)
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /skip|explore on my own/i.test(n.innerText)); if (el) el.click() })
await wait(500)
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /use example brief/i.test(n.innerText)); if (el) el.click() })
await wait(400)
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /analyse brief/i.test(n.innerText)); if (el) el.click() })
await p.waitForSelector('.react-flow__node', { timeout: 45000 }).catch(() => {})
await wait(2200)

// select a Missing requirement and open the advisor
const target = await p.evaluate(() => {
  const els = [...document.querySelectorAll('.react-flow__node')]
  const el = els.find((n) => /payment/i.test(n.innerText)) || els[0]
  const r = el.getBoundingClientRect()
  return { id: el.getAttribute('data-id'), x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }
})
await p.mouse.move(target.x, target.y); await wait(120)
await p.mouse.down(); await wait(80); await p.mouse.up()
await wait(1200)
await p.evaluate(() => document.querySelector('.adv-toggle')?.click())
await wait(3000)

const blocks = await p.evaluate(() => {
  const out = {}
  document.querySelectorAll('.adv-block').forEach((el, i) => {
    out[`block${i}:${(el.querySelector('.s-sec-label') || {}).innerText || ''}`] = el.innerText
  })
  const rm = document.querySelector('.adv-remove')
  if (rm) out['adv-remove-innerText'] = rm.innerText
  const axis = document.querySelector('.adv-axis-top')
  if (axis) out['axis-top-innerText'] = axis.innerText
  const lvl = document.querySelector('.adv-level')
  if (lvl) out['adv-level-innerText'] = lvl.innerText
  const meta = document.querySelector('.s-graph-meta')
  if (meta) out['graph-meta'] = meta.innerText
  const insp = [...document.querySelectorAll('button')].find((n) => /^Inspect/.test(n.innerText))
  if (insp) out['inspect-btn'] = insp.innerText
  return out
})
for (const [k, v] of Object.entries(blocks)) {
  const flat = v.replace(/\n/g, ' ⏎ ')
  log(k, { joined: JOINED.test(flat), text: flat.slice(0, 260) })
}
await p.screenshot({ path: '/tmp/adv-spacing-1280.png' })
await b.close()
