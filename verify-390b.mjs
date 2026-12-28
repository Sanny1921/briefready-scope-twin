import puppeteer from 'puppeteer-core'

const URL = 'https://briefready-scope-twin-1ccv.vercel.app/'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const log = (what, extra) => console.log(`${new Date().toISOString().slice(11, 23)} ${what}${extra !== undefined ? ' ' + JSON.stringify(extra) : ''}`)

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
await p.waitForSelector('.react-flow__node', { timeout: 45000 }).catch(() => {})
await wait(3500)

// click the first node that is actually inside the viewport
const node = await p.evaluate(() => {
  for (const el of document.querySelectorAll('.react-flow__node')) {
    const r = el.getBoundingClientRect()
    const x = Math.round(r.left + r.width / 2)
    const y = Math.round(r.top + r.height / 2)
    if (x > 4 && x < window.innerWidth - 4 && y > 60 && y < window.innerHeight - 4) {
      const hit = document.elementFromPoint(x, y)?.closest('.react-flow__node')
      if (hit === el) return { id: el.getAttribute('data-id'), x, y, text: el.innerText.replace(/\s+/g, ' ').slice(0, 40) }
    }
  }
  return null
})
log('node', node)
if (node) {
  await p.mouse.move(node.x, node.y); await wait(120)
  await p.mouse.down(); await wait(90); await p.mouse.up()
  await wait(2000)
}
log('inspector', await p.evaluate(() => {
  const el = document.querySelector('.s-insp-title')
  const r = el && el.getBoundingClientRect()
  return { title: el?.textContent?.trim() || null, top: r ? Math.round(r.top) : null }
}))

const box = await p.evaluate(() => {
  const el = document.querySelector('.adv-toggle')
  if (!el) return null
  el.scrollIntoView({ block: 'center' })
  const r = el.getBoundingClientRect()
  return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), label: el.innerText }
})
log('toggle', box)
if (box) {
  await wait(500)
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
      inView: or ? or.top < window.innerHeight && or.top > 0 : null,
    }
  })
  log('390 advisor', { filledMs, ...adv })
  await p.screenshot({ path: '/tmp/final-390-adv.png' })
}
await b.close()
