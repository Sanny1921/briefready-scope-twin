import puppeteer from 'puppeteer-core'

const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const stamp = (what, extra) => console.log(`${new Date().toISOString().slice(11, 23)} ${what}${extra ? ' ' + JSON.stringify(extra) : ''}`)

const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: { width: 1280, height: 800 } })
const p = await b.newPage()
await p.setCacheEnabled(false)
let advStart = 0
p.on('request', (r) => { if (/\/api\/advisor/.test(r.url())) advStart = Date.now() })
p.on('response', async (r) => {
  if (/\/api\/advisor/.test(r.url())) {
    stamp('advisor response', { ms: Date.now() - advStart, status: r.status() })
  }
})

await p.goto('https://briefready-scope-twin-1ccv.vercel.app/', { waitUntil: 'domcontentloaded' })
await wait(2200)
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /skip|explore on my own/i.test(n.innerText)); if (el) el.click() })
await wait(700)
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /use example brief/i.test(n.innerText)); if (el) el.click() })
await wait(600)
const t0 = Date.now()
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /analyse brief/i.test(n.innerText)); if (el) el.click() })
for (let i = 0; i < 40; i++) { await wait(1000); if (await p.evaluate(() => document.querySelectorAll('[class*="req"]').length > 0)) break }
stamp('analysis ready', { ms: Date.now() - t0 })
await wait(2500)

// select the node inside the graph, then confirm the inspector shows it
const clicked = await p.evaluate(() => {
  const nodes = [...document.querySelectorAll('.react-flow__node, [class*="node"]')]
  const el = nodes.find((n) => /payment gateway/i.test(n.innerText || ''))
  if (!el) return null
  const r = el.getBoundingClientRect()
  return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), text: el.innerText.replace(/\s+/g, ' ').slice(0, 40) }
})
stamp('node box', clicked)
if (clicked) { await p.mouse.move(clicked.x, clicked.y); await wait(120); await p.mouse.down(); await wait(70); await p.mouse.up() }
await wait(1800)
const inspector = await p.evaluate(() => ({
  title: (document.querySelector('.s-insp-title') || {}).innerText || null,
  toggle: !!([...document.querySelectorAll('button')].find((n) => /could this be done another way/i.test(n.innerText))),
}))
stamp('inspector', inspector)

const box = await p.evaluate(() => {
  const el = [...document.querySelectorAll('button')].find((n) => /could this be done another way|hide the alternatives/i.test(n.innerText))
  if (!el) return null
  const r = el.getBoundingClientRect()
  return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }
})
const t1 = Date.now()
if (box) { await p.mouse.move(box.x, box.y); await wait(120); await p.mouse.down(); await wait(70); await p.mouse.up() }
let filled = 0
for (let i = 0; i < 60; i++) {
  await wait(500)
  const n = await p.evaluate(() => document.querySelectorAll('.adv-option').length)
  if (n > 0) { filled = Date.now() - t1; break }
}
const state = await p.evaluate(() => ({
  options: document.querySelectorAll('.adv-option').length,
  blocks: document.querySelectorAll('.adv-block').length,
  panelText: (document.querySelector('.adv-block') || {}).innerText ? document.querySelector('.adv-block').innerText.replace(/\s+/g, ' ').slice(0, 160) : null,
  title: (document.querySelector('.s-insp-title') || {}).innerText || null,
}))
stamp('panel', { filledMs: filled, ...state })
await p.screenshot({ path: '/tmp/desk-r5.png' })
try { await b.close() } catch { /* gone */ }
