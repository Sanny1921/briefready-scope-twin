import puppeteer from 'puppeteer-core'

const URL = 'https://briefready-scope-twin-1ccv.vercel.app/'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const log = (what, extra) => console.log(`${new Date().toISOString().slice(11, 23)} ${what}${extra !== undefined ? ' ' + JSON.stringify(extra) : ''}`)

const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: { width: 390, height: 780 } })
const p = await b.newPage()
await p.setCacheEnabled(false)
p.on('response', async (r) => {
  if (/\/api\//.test(r.url())) {
    const body = await r.text().catch(() => '')
    log('  api', { path: r.url().split('/api/')[1], status: r.status(), body: body.slice(0, 120) })
  }
})
await p.goto(URL, { waitUntil: 'domcontentloaded' })
await wait(2000)
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /skip|explore on my own/i.test(n.innerText)); if (el) el.click() })
await wait(500)
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /use example brief/i.test(n.innerText)); if (el) el.click() })
await wait(400)
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /analyse brief/i.test(n.innerText)); if (el) el.click() })
await p.waitForSelector('.react-flow__node', { timeout: 45000 }).catch(() => {})
await wait(3500)

// select from the requirement table, which is the reachable path at 390
const row = await p.evaluate(() => {
  const btns = [...document.querySelectorAll('button.link-title')]
  const el = btns.find((n) => /payment/i.test(n.innerText)) || btns[0]
  if (!el) return null
  el.scrollIntoView({ block: 'center' })
  const r = el.getBoundingClientRect()
  return { text: el.innerText.trim(), x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }
})
log('row', row)
if (row) {
  await p.mouse.move(row.x, row.y); await wait(120)
  await p.mouse.down(); await wait(80); await p.mouse.up()
  await wait(2000)
}
const title = await p.evaluate(() => (document.querySelector('.s-insp-title') || {}).textContent?.trim() || null)
const drawerOpen = await p.evaluate(() => {
  const el = document.querySelector('.s-insp-title')
  const r = el && el.getBoundingClientRect()
  return { title: el?.textContent?.trim(), top: r ? Math.round(r.top) : null, inView: r ? r.top >= 0 && r.top < window.innerHeight : null }
})
log('after row click', drawerOpen)

const box = await p.evaluate(() => {
  const el = document.querySelector('.adv-toggle')
  if (!el) return null
  el.scrollIntoView({ block: 'center' })
  const r = el.getBoundingClientRect()
  return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), label: el.innerText }
})
log('toggle', box)
if (box) {
  await wait(400)
  const t = Date.now()
  await p.mouse.move(box.x, box.y); await wait(100)
  await p.mouse.down(); await wait(80); await p.mouse.up()
  let filledMs = null
  for (let i = 0; i < 80; i++) {
    await wait(250)
    if (await p.evaluate(() => document.querySelectorAll('.adv-option').length > 0)) { filledMs = Date.now() - t; break }
  }
  const adv = await p.evaluate(() => {
    const hrs = document.querySelector('.adv-remove-hours')
    const meta = document.querySelector('.adv-remove-meta')
    const r1 = hrs && hrs.getBoundingClientRect()
    const r2 = meta && meta.getBoundingClientRect()
    const opt = document.querySelector('.adv-option')
    const or = opt && opt.getBoundingClientRect()
    return {
      options: document.querySelectorAll('.adv-option').length,
      removeText: (document.querySelector('.adv-remove') || {}).innerText?.replace(/\n/g, ' ⏎ ') || null,
      gap: r1 && r2 ? Math.round((r2.left - r1.right) * 10) / 10 : null,
      sameLine: r1 && r2 ? Math.abs(r1.top - r2.top) < 6 : null,
      firstOptionTop: or ? Math.round(or.top) : null,
      inView: or ? or.top < window.innerHeight : null,
    }
  })
  log('390 advisor', { filledMs, ...adv })
  await p.screenshot({ path: '/tmp/final-390.png' })
}
await b.close()
