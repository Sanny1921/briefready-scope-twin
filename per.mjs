import puppeteer from 'puppeteer-core'
const base = process.env.BASE || 'http://127.0.0.1:8000'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: { width: 1440, height: 900 } })
const p = await b.newPage(); const logs = []
p.on('console', (m) => { if (m.type() === 'error') logs.push(m.text().slice(0, 200)) })
await p.goto(base + '/', { waitUntil: 'domcontentloaded' }); await wait(2000)
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((b) => /start guided tour/i.test(b.innerText)); if (el) el.click() }); await wait(400)
await p.keyboard.press('Escape'); await wait(300)
await p.evaluate(() => { const el = document.querySelector('[data-tour="example-brief"]'); if (el) el.click() }); await wait(400)
await p.evaluate(() => { const el = document.querySelector('[data-tour="analyse"]'); if (el) el.click() })
for (let i = 0; i < 40; i++) { await wait(1500); if (await p.evaluate(() => !!document.querySelector('.s-req'))) break }
const btn = await p.evaluate(() => { const el = document.querySelector('[data-tour="personas"]'); if (!el) return null; const r = el.getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) } })
if (!btn) { console.log(JSON.stringify({ error: 'no button' })); await b.close(); process.exit(0) }
await p.mouse.move(btn.x, btn.y); await wait(120); await p.mouse.down(); await wait(80); await p.mouse.up()
await wait(9000)
const state = await p.evaluate(() => {
  const openLine = (document.querySelector('.per-open') || {}).innerText || null
  const sheet = document.querySelector('.s-sheet')
  const tabs = [...document.querySelectorAll('.per-tab')].map((t) => t.innerText.replace(/\s+/g, ' '))
  const cards = document.querySelectorAll('.per-card').length
  const head = (document.querySelector('.per-headline') || {}).innerText || null
  const body = document.querySelector('.s-sheet-body')
  return { open: !!sheet, tabs, cards, head, openLine, summaryCards: document.querySelectorAll('.per-sum-card').length, resolveButtons: document.querySelectorAll('.per-resolve').length, scrollH: body ? body.scrollHeight : null, clientH: body ? body.clientHeight : null,
    text: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 400) }
})
const scroll = await p.evaluate(() => {
  const sheet = document.querySelector('.s-sheet'); const body = document.querySelector('.s-sheet-body')
  const s = { sheetScroll: sheet.scrollHeight, sheetClient: sheet.clientHeight, bodyScroll: body.scrollHeight, bodyClient: body.clientHeight, bodyOverflow: getComputedStyle(body).overflowY }
  return s
})
await p.evaluate(() => { const body = document.querySelector('.s-sheet-body'); const sheet = document.querySelector('.s-sheet'); if (sheet.scrollHeight > sheet.clientHeight) sheet.scrollTop = sheet.scrollHeight; if (body.scrollHeight > body.clientHeight) body.scrollTop = body.scrollHeight })
await wait(600)
const bottom = await p.evaluate(() => (document.querySelector('.s-sheet').innerText || '').replace(/\s+/g, ' ').slice(-420))
await p.screenshot({ path: '/tmp/personas-bottom.png' })
await p.evaluate(() => { const body = document.querySelector('.s-sheet-body'); const sheet = document.querySelector('.s-sheet'); if (sheet.scrollTop) sheet.scrollTop = 0; if (body.scrollTop) body.scrollTop = 0 })
await wait(400)
await p.screenshot({ path: '/tmp/personas.png' })
state.scroll = scroll; state.bottom = bottom
console.log(JSON.stringify({ state, logs }, null, 1)); await b.close()
