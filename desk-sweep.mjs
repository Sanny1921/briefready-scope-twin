import puppeteer from 'puppeteer-core'

const URL = 'https://briefready-scope-twin-1ccv.vercel.app/'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const log = (what, extra) => console.log(`${new Date().toISOString().slice(11, 23)} ${what}${extra !== undefined ? ' ' + JSON.stringify(extra) : ''}`)

async function boot(width, height) {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: { width, height } })
  const p = await b.newPage()
  await p.setCacheEnabled(false)
  let advReq = 0
  p.on('request', (r) => { if (/\/api\/advisor/.test(r.url())) advReq = Date.now() })
  p.on('response', (r) => { if (/\/api\/advisor/.test(r.url())) log(`  W=${width} net`, { ms: Date.now() - advReq, status: r.status() }) })
  await p.goto(URL, { waitUntil: 'domcontentloaded' })
  await wait(2000)
  await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /skip|explore on my own/i.test(n.innerText)); if (el) el.click() })
  await wait(500)
  await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /use example brief/i.test(n.innerText)); if (el) el.click() })
  await wait(400)
  await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /analyse brief/i.test(n.innerText)); if (el) el.click() })
  await p.waitForSelector('.react-flow__node', { timeout: 45000 }).catch(() => {})
  await wait(2200)
  return { b, p }
}

async function pickMissing(p) {
  const ids = await p.evaluate(() => [...document.querySelectorAll('.react-flow__node')].map((el) => ({ id: el.getAttribute('data-id'), text: (el.innerText || '').replace(/\s+/g, ' ') })))
  const target = ids.find((n) => /payment/i.test(n.text)) || ids.find((n) => /missing/i.test(n.text)) || ids[0]
  return { ids, target }
}

async function selectNode(p, id) {
  for (let i = 0; i < 5; i++) {
    await p.evaluate((id) => document.querySelector(`.react-flow__node[data-id="${id}"]`)?.scrollIntoView({ block: 'center' }), id)
    await wait(500)
    const probe = await p.evaluate((id) => {
      const el = document.querySelector(`.react-flow__node[data-id="${id}"]`)
      if (!el) return null
      const r = el.getBoundingClientRect()
      const x = Math.round(r.left + r.width / 2), y = Math.round(r.top + r.height / 2)
      const hit = document.elementFromPoint(x, y)
      return { x, y, hitId: hit?.closest('.react-flow__node')?.getAttribute('data-id'), text: (el.innerText || '').replace(/\s+/g, ' ').slice(0, 44) }
    }, id)
    if (!probe) return null
    if (probe.hitId !== id) { log('  retry select', { id, hitId: probe.hitId }); continue }
    await p.mouse.move(probe.x, probe.y); await wait(110)
    await p.mouse.down(); await wait(90); await p.mouse.up()
    await wait(1200)
    const title = await p.evaluate(() => (document.querySelector('.s-insp-title') || {}).textContent?.trim() || null)
    return { title, expected: probe.text }
  }
  return null
}

async function openAdvisor(p) {
  const box = await p.evaluate(() => {
    const el = document.querySelector('.adv-toggle')
    if (!el) return null
    el.scrollIntoView({ block: 'center' })
    const r = el.getBoundingClientRect()
    return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), label: el.innerText }
  })
  if (!box) return { error: 'no toggle' }
  await wait(400)
  const t = Date.now()
  await p.mouse.move(box.x, box.y); await wait(100)
  await p.mouse.down(); await wait(80); await p.mouse.up()
  let filledMs = null
  for (let i = 0; i < 80; i++) {
    await wait(250)
    const n = await p.evaluate(() => document.querySelectorAll('.adv-option').length)
    if (n > 0) { filledMs = Date.now() - t; break }
  }
  const state = await p.evaluate(() => {
    const first = document.querySelector('.adv-option')
    const r = first && first.getBoundingClientRect()
    const adv = document.querySelector('.adv')
    const ar = adv && adv.getBoundingClientRect()
    return {
      options: document.querySelectorAll('.adv-option').length,
      firstTop: r ? Math.round(r.top) : null,
      panelTop: ar ? Math.round(ar.top) : null,
      visible: r ? r.top < window.innerHeight && r.bottom > 0 : null,
      overlapWithSimulate: (() => {
        const sim = [...document.querySelectorAll('button')].find((n) => /simulate a change/i.test(n.innerText))
        if (!sim || !ar) return null
        const sr = sim.getBoundingClientRect()
        return !(ar.bottom < sr.top || ar.top > sr.bottom || ar.right < sr.left || ar.left > sr.right)
      })(),
      text: adv ? adv.innerText.replace(/\s+/g, ' ').slice(0, 200) : null,
    }
  })
  return { label: box.label, filledMs, ...state }
}

// 1. The proof shot at 1280.
{
  const { b, p } = await boot(1280, 800)
  const { target, ids } = await pickMissing(p)
  log('1280 target', target)
  const sel = await selectNode(p, target.id)
  log('1280 select', sel)
  const adv = await openAdvisor(p)
  log('1280 advisor', adv)
  await p.screenshot({ path: '/tmp/desk-1280-proof.png' })
  await b.close()
}

// 2. Laptop widths: does the inspector and its advisor exist at all?
for (const w of [1366, 1440, 1536]) {
  const { b, p } = await boot(w, 800)
  const { target } = await pickMissing(p)
  const sel = await selectNode(p, target.id)
  const adv = await openAdvisor(p)
  log(`W=${w}`, { sel, adv })
  await p.screenshot({ path: `/tmp/desk-${w}.png` })
  await b.close()
}
