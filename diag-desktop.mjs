import puppeteer from 'puppeteer-core'

const URL = 'https://briefready-scope-twin-1ccv.vercel.app/'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const log = (what, extra) => console.log(`${new Date().toISOString().slice(11, 23)} ${what}${extra !== undefined ? ' ' + JSON.stringify(extra) : ''}`)

async function run(width, height) {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: { width, height } })
  const p = await b.newPage()
  await p.setCacheEnabled(false)
  let advReq = 0
  p.on('request', (r) => { if (/\/api\/advisor/.test(r.url())) advReq = Date.now() })
  p.on('response', (r) => { if (/\/api\/advisor/.test(r.url())) log(`  W=${width} advisor net`, { ms: Date.now() - advReq, status: r.status() }) })

  await p.goto(URL, { waitUntil: 'domcontentloaded' })
  await wait(2200)
  await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /skip|explore on my own/i.test(n.innerText)); if (el) el.click() })
  await wait(600)
  await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /use example brief/i.test(n.innerText)); if (el) el.click() })
  await wait(500)
  await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /analyse brief/i.test(n.innerText)); if (el) el.click() })
  await p.waitForSelector('.react-flow__node', { timeout: 45000 }).catch(() => {})
  await wait(2500)

  const nodes = await p.evaluate(() => [...document.querySelectorAll('.react-flow__node')].map((el) => {
    const r = el.getBoundingClientRect()
    return { id: el.getAttribute('data-id'), text: (el.innerText || '').replace(/\s+/g, ' ').slice(0, 48), x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), w: Math.round(r.width), h: Math.round(r.height) }
  }))
  log(`W=${width} nodes`, { count: nodes.length, ids: nodes.map((n) => n.id) })
  nodes.forEach((n) => log('   node', n))

  const target = nodes.find((n) => /payment/i.test(n.text)) || nodes[0]
  if (!target) { log('no nodes'); await p.screenshot({ path: `/tmp/diag-${width}.png` }); await b.close(); return }

  const hit = await p.evaluate(({ x, y }) => {
    const el = document.elementFromPoint(x, y)
    const node = el && el.closest('.react-flow__node')
    return { tag: el && el.tagName, cls: ((el && el.className) || '').toString().slice(0, 70), nodeId: node && node.getAttribute('data-id') }
  }, target)
  log(`W=${width} hit test on ${target.id}`, hit)

  await p.mouse.move(target.x, target.y); await wait(120)
  await p.mouse.down(); await wait(80); await p.mouse.up()
  await wait(1500)
  const sel = await p.evaluate(() => ({
    inspTitle: (document.querySelector('.s-insp-title') || {}).textContent?.trim().slice(0, 60) || null,
    selected: [...document.querySelectorAll('.react-flow__node.selected')].map((e) => e.getAttribute('data-id')),
    toggleText: ([...document.querySelectorAll('button')].find((n) => /could this be done another way|hide/i.test(n.innerText)) || {}).innerText || null,
  }))
  log(`W=${width} after node click`, sel)

  const box = await p.evaluate(() => {
    const el = document.querySelector('.adv-toggle')
    if (!el) return null
    el.scrollIntoView({ block: 'center' })
    const r = el.getBoundingClientRect()
    return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), text: el.innerText, inView: r.top > 0 && r.bottom < window.innerHeight }
  })
  log(`W=${width} toggle`, box)
  if (box) {
    const t1 = Date.now()
    await p.mouse.move(box.x, box.y); await wait(120)
    await p.mouse.down(); await wait(80); await p.mouse.up()
    let filledMs = null, options = 0
    for (let i = 0; i < 60; i++) {
      await wait(500)
      const n = await p.evaluate(() => document.querySelectorAll('.adv-option').length)
      if (n > 0) { filledMs = Date.now() - t1; options = n; break }
    }
    const panel = await p.evaluate(() => {
      const el = document.querySelector('.adv')
      const r = el && el.getBoundingClientRect()
      return {
        panelText: el ? el.innerText.replace(/\s+/g, ' ').slice(0, 320) : null,
        top: r ? Math.round(r.top) : null, height: r ? Math.round(r.height) : null,
        viewport: window.innerHeight,
        open: !!document.querySelector('.adv-toggle[aria-expanded="true"]'),
      }
    })
    log(`W=${width} panel`, { filledMs, options, ...panel })
  }
  await p.screenshot({ path: `/tmp/diag-${width}.png` })
  await b.close()
}

await run(1280, 800)
await run(390, 780)
