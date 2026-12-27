import puppeteer from 'puppeteer-core'
const base = 'http://127.0.0.1:8000'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: { width: 1440, height: 900 } })
const p = await b.newPage()
const out = {}
await p.goto(base + '/', { waitUntil: 'domcontentloaded' }); await wait(2000)
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((b) => /start guided tour/i.test(b.innerText)); if (el) el.click() }); await wait(400)
await p.keyboard.press('Escape'); await wait(300)
await p.evaluate(() => { const el = document.querySelector('[data-tour="example-brief"]'); if (el) el.click() }); await wait(400)
await p.evaluate(() => { const el = document.querySelector('[data-tour="analyse"]'); if (el) el.click() })
let ready = false
for (let i = 0; i < 40; i++) { await wait(1500); ready = await p.evaluate(() => !!document.querySelector('.s-req')); if (ready) break }
out.analysisSettled = ready
const titles = await p.evaluate(() => [...document.querySelectorAll('.s-req')].map((e) => e.innerText.replace(/\s+/g, ' ').slice(0, 60)))
out.requirements = titles
const cands = ['Search', 'Mobile layout', 'Product photos', 'Shopping cart']
out.tries = []
for (const name of cands) {
  await p.evaluate((n) => { const el = [...document.querySelectorAll('.s-req')].find((b) => b.innerText.toLowerCase().includes(n.toLowerCase())); if (el) el.click() }, name)
  await wait(1800)
  const pt = await p.evaluate(() => { const el = document.querySelector('[data-tour="advisor"]'); if (!el) return null; const r = el.getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) } })
  if (!pt) { out.tries.push({ name, noToggle: true }); continue }
  await p.mouse.move(pt.x, pt.y); await wait(120); await p.mouse.down(); await wait(80); await p.mouse.up()
  await wait(8000)
  const got = await p.evaluate(() => {
    const opts = [...document.querySelectorAll('.adv-option')]
    const first = opts[0]; const r = first ? first.getBoundingClientRect() : null
    const notes = [...document.querySelectorAll('.adv-note')].map((n) => n.innerText.replace(/\s+/g, ' '))
    return {
      options: opts.length,
      names: opts.map((o) => o.querySelector('.adv-option-name')?.innerText),
      heads: opts.map((o) => (o.querySelector('.adv-option-head')?.innerText || '').replace(/\s+/g, ' ')),
      firstTop: r ? Math.round(r.top) : null,
      firstBottom: r ? Math.round(r.bottom) : null,
      viewportH: innerHeight,
      firstVisible: r ? r.top >= 0 && r.bottom <= innerHeight : null,
      empty: /No curated alternatives/.test(document.body.innerText),
      note: notes[0] || null,
      toggle: (document.querySelector('[data-tour="advisor"]') || {}).innerText,
      section: (document.querySelector('.adv-block')?.innerText || '').replace(/\s+/g, ' ').slice(0, 220),
    }
  })
  out.tries.push({ name, ...got })
  if (got.options >= 2 && got.empty === false) { out.advisor = got; out.picked = name; break }
  // close the panel again before trying the next requirement
  await p.mouse.move(pt.x, pt.y); await wait(100); await p.mouse.down(); await wait(80); await p.mouse.up(); await wait(600)
}
await p.screenshot({ path: '/tmp/gen-adv.png' })
console.log(JSON.stringify(out, null, 1))
await b.close()
