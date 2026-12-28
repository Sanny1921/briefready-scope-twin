import puppeteer from 'puppeteer-core'

const URL = 'https://briefready-scope-twin-1ccv.vercel.app/'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const log = (what, extra) => console.log(`${new Date().toISOString().slice(11, 23)} ${what}${extra !== undefined ? ' ' + JSON.stringify(extra) : ''}`)

const AUDIT = () => {
  const out = []
  const seen = new Set()
  const visible = (el) => {
    const r = el.getBoundingClientRect()
    const s = getComputedStyle(el)
    return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && s.opacity !== '0'
  }
  for (const el of document.querySelectorAll('*')) {
    if (!visible(el)) continue
    if (el.closest('ol')) continue
    if (el.classList.contains('s-metrics-grid') || el.classList.contains('mini-grid-2') || el.classList.contains('mini-grid-3')) continue
    const kids = [...el.childNodes].filter((n) => n.nodeType === 1 || (n.nodeType === 3 && n.nodeValue.trim()))
    for (let i = 0; i < kids.length - 1; i++) {
      const a = kids[i]
      const b = kids[i + 1]
      if (a.nodeType !== 1 || b.nodeType !== 1) continue
      if (!a.innerText || !b.innerText) continue
      if (!visible(a) || !visible(b)) continue
      const ar = a.getBoundingClientRect()
      const br = b.getBoundingClientRect()
      const sameLine = Math.abs(ar.top - br.top) < 6 && ar.height > 4 && br.height > 4
      const gap = br.left - ar.right
      if (sameLine && gap > -1 && gap < 2) {
        const key = `${a.className}|${b.className}`
        if (seen.has(key)) continue
        seen.add(key)
        out.push({ joined: `${a.innerText.trim().slice(-24)} ❌ ${b.innerText.trim().slice(0, 24)}`, a: `${a.tagName}.${a.className}`, b: `${b.tagName}.${b.className}`, parent: `${el.tagName}.${el.className}`.slice(0, 60) })
      }
    }
  }
  return out
}

async function boot(width, height) {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: { width, height } })
  const p = await b.newPage()
  await p.setCacheEnabled(false)
  p.on('response', async (r) => {
    if (/\/api\/projects/.test(r.url())) {
      const body = await r.text().catch(() => '')
      log(`  W=${width} /api/projects`, { status: r.status(), body: body.slice(0, 160) })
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
  await wait(3000)
  return { b, p }
}

async function selectAndAdvise(p, width) {
  const id = await p.evaluate(() => {
    const els = [...document.querySelectorAll('.react-flow__node')]
    const el = els.find((n) => /payment/i.test(n.innerText)) || els[0]
    if (!el) return null
    el.scrollIntoView({ block: 'center' })
    return el.getAttribute('data-id')
  })
  await wait(600)
  for (let i = 0; i < 4; i++) {
    const probe = await p.evaluate((id) => {
      const el = document.querySelector(`.react-flow__node[data-id="${id}"]`)
      if (!el) return null
      const r = el.getBoundingClientRect()
      const x = Math.round(r.left + r.width / 2), y = Math.round(r.top + r.height / 2)
      return { x, y, hit: document.elementFromPoint(x, y)?.closest('.react-flow__node')?.getAttribute('data-id') }
    }, id)
    if (probe && probe.hit === id && probe.x > 0 && probe.x < width && probe.y > 0) {
      await p.mouse.move(probe.x, probe.y); await wait(110)
      await p.mouse.down(); await wait(90); await p.mouse.up()
      break
    }
    await wait(400)
  }
  await wait(1600)
  const title = await p.evaluate(() => (document.querySelector('.s-insp-title') || {}).textContent?.trim() || null)
  // open the advisor with a real click
  const box = await p.evaluate(() => {
    const el = document.querySelector('.adv-toggle')
    if (!el) return null
    el.scrollIntoView({ block: 'center' })
    const r = el.getBoundingClientRect()
    return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), label: el.innerText }
  })
  if (!box) return { title, adv: null }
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
    const rm = document.querySelector('.adv-remove')
    const hrs = document.querySelector('.adv-remove-hours')
    const meta = document.querySelector('.adv-remove-meta')
    const r1 = hrs && hrs.getBoundingClientRect()
    const r2 = meta && meta.getBoundingClientRect()
    const opt = document.querySelector('.adv-option')
    return {
      options: document.querySelectorAll('.adv-option').length,
      removeText: rm ? rm.innerText.replace(/\n/g, ' ⏎ ') : null,
      gap: r1 && r2 ? Math.round((r2.left - r1.right) * 10) / 10 : null,
      sameLine: r1 && r2 ? Math.abs(r1.top - r2.top) < 6 : null,
      firstOptionTop: opt ? Math.round(opt.getBoundingClientRect().top) : null,
      inView: opt ? opt.getBoundingClientRect().top < window.innerHeight : null,
    }
  })
  return { title, filledMs, adv }
}

for (const [w, h] of [[1280, 800], [390, 780]]) {
  const { b, p } = await boot(w, h)
  const res = await selectAndAdvise(p, w)
  log(`W=${w} result`, res)
  const flags = await p.evaluate(AUDIT)
  log(`W=${w} remaining joined pairs`, { count: flags.length })
  flags.forEach((f) => log('    ', f))
  await p.screenshot({ path: `/tmp/final-${w}.png` })
  await b.close()
}
