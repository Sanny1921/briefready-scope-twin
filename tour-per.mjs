import puppeteer from 'puppeteer-core'
const base = 'http://127.0.0.1:8000'; const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: { width: 1440, height: 900 } })
const p = await b.newPage(); const logs = []
p.on('console', (m) => { if (m.type() === 'error') logs.push(m.text().slice(0, 160)) })
await p.goto(base + '/', { waitUntil: 'domcontentloaded' }); await wait(1800)
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((b) => /start guided tour/i.test(b.innerText)); if (el) el.click() }); await wait(500)
await p.keyboard.press('Escape'); await wait(300)
await p.evaluate(() => { const el = document.querySelector('[data-tour="example-brief"]'); if (el) el.click() }); await wait(300)
await p.evaluate(() => { const el = document.querySelector('[data-tour="analyse"]'); if (el) el.click() })
for (let i = 0; i < 40; i++) { await wait(1500); if (await p.evaluate(() => !!document.querySelector('.s-req'))) break }
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((b) => /^Guide$/.test(b.innerText.trim())); if (el) el.click() }); await wait(900)
const found = await p.evaluate(() => { const heads = [...document.querySelectorAll('.guide-section-head')]; const h = heads.find((x) => /five reviewers/i.test(x.innerText)); if (!h) return false; h.click(); return true })
await wait(700)
const clicked = await p.evaluate(() => { const links = [...document.querySelectorAll('.guide-inline-link')]; const l = links.find((x) => /show me in the app/i.test(x.innerText)); if (!l) return false; l.click(); return true })
await wait(4500)
const st = await p.evaluate(() => ({
  sheet: !!document.querySelector('.s-sheet'),
  title: (document.querySelector('.s-sheet-top h2') || {}).innerText || null,
  tabs: document.querySelectorAll('.per-tab').length,
  ring: !!document.querySelector('[class*="spotlight"], [class*="tour-ring"]'),
  tip: (document.querySelector('[class*="tooltip"]') || {}).innerText ? document.querySelector('[class*="tooltip"]').innerText.replace(/\s+/g, ' ').slice(0, 140) : null,
}))
await p.screenshot({ path: '/tmp/tour-personas.png' })
console.log(JSON.stringify({ found, clicked, st, logs }, null, 1)); await b.close()
