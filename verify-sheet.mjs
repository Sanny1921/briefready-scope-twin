import puppeteer from 'puppeteer-core'

const URL = 'https://briefready-scope-twin-1ccv.vercel.app/'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const log = (what, extra) => console.log(`${new Date().toISOString().slice(11, 23)} ${what}${extra !== undefined ? ' ' + JSON.stringify(extra) : ''}`)

const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: { width: 1280, height: 900 } })
const p = await b.newPage()
await p.setCacheEnabled(false)
let t = 0
p.on('request', (r) => { if (/\/api\//.test(r.url())) { t = Date.now(); log('  req', r.url().split('/api/')[1]) } })
p.on('response', (r) => { if (/\/api\//.test(r.url())) log('  res', { path: r.url().split('/api/')[1], status: r.status(), ms: Date.now() - t }) })

await p.goto(URL, { waitUntil: 'domcontentloaded' })
await wait(2000)
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /skip|explore on my own/i.test(n.innerText)); if (el) el.click() })
await wait(500)
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /use example brief/i.test(n.innerText)); if (el) el.click() })
await wait(400)
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /analyse brief/i.test(n.innerText)); if (el) el.click() })
await p.waitForSelector('.react-flow__node', { timeout: 45000 }).catch(() => {})

// Open Scenarios as early as a real person could: right after the graph appears,
// while the project save is still in flight.
await wait(1200)
await p.evaluate(() => { const el = document.querySelector('[aria-label="More actions"]'); if (el) el.click() })
await wait(600)
await p.evaluate(() => { const el = [...document.querySelectorAll('button, [role="menuitem"]')].find((n) => /^scenarios$/i.test((n.innerText || '').trim())); if (el) el.click() })
const t0 = Date.now()
let state = null
for (let i = 0; i < 40; i++) {
  await wait(500)
  state = await p.evaluate(() => {
    const sheet = document.querySelector('.s-sheet, [role="dialog"]')
    const text = (sheet || document.body).innerText.replace(/\s+/g, ' ')
    const hasField = !!document.querySelector('#scenario-name')
    return {
      preparing: /Saving this project so a scenario can be kept/.test(text),
      deadEnd: /has not reached the server yet|not saved on the server yet/.test(text),
      hasField,
      snippet: text.slice(0, 200),
    }
  })
  if (state.hasField || state.deadEnd) break
}
log('scenarios sheet', { ms: Date.now() - t0, ...state })
await p.screenshot({ path: '/tmp/sheet-early.png' })

// close the sheet, then check the advisor rail scroll on a real node click
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /^close$/i.test((n.innerText || '').trim())); if (el) el.click() })
await wait(1500)
const node = await p.evaluate(() => {
  for (const el of document.querySelectorAll('.react-flow__node')) {
    const r = el.getBoundingClientRect()
    const x = Math.round(r.left + r.width / 2)
    const y = Math.round(r.top + r.height / 2)
    if (x > 4 && x < window.innerWidth - 4 && y > 60 && y < window.innerHeight - 4 && document.elementFromPoint(x, y)?.closest('.react-flow__node') === el) {
      return { id: el.getAttribute('data-id'), x, y }
    }
  }
  return null
})
log('node', node)
if (node) {
  await p.mouse.move(node.x, node.y); await wait(120)
  await p.mouse.down(); await wait(90); await p.mouse.up()
  await wait(1500)
  const box = await p.evaluate(() => {
    const el = document.querySelector('.adv-toggle')
    if (!el) return null
    const r = el.getBoundingClientRect()
    return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }
  })
  if (box) {
    await p.mouse.move(box.x, box.y); await wait(100)
    await p.mouse.down(); await wait(80); await p.mouse.up()
    await wait(2500)
    const rail = await p.evaluate(() => {
      const adv = document.querySelector('.adv')
      const conf = document.querySelector('.s-conf-track')
      const toggle = document.querySelector('.adv-toggle')
      const railEl = document.querySelector('.s-insp-body')
      const rr = railEl && railEl.getBoundingClientRect()
      const ar = adv && adv.getBoundingClientRect()
      const cr = conf && conf.getBoundingClientRect()
      const tr = toggle && toggle.getBoundingClientRect()
      return {
        railTop: rr ? Math.round(rr.top) : null,
        advTop: ar ? Math.round(ar.top) : null,
        toggleTop: tr ? Math.round(tr.top) : null,
        confTrackTop: cr ? Math.round(cr.top) : null,
        confTrackBottom: cr ? Math.round(cr.bottom) : null,
        confSliced: cr && rr ? cr.top < rr.top && cr.bottom > rr.top + 2 : null,
        options: document.querySelectorAll('.adv-option').length,
      }
    })
    log('rail after open', rail)
    await p.screenshot({ path: '/tmp/rail-after-open.png' })
  }
}
await b.close()
