import puppeteer from 'puppeteer-core'
const base = process.env.BASE || 'http://127.0.0.1:8000'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: { width: 1440, height: 900 } })
const p = await b.newPage(); const logs = []
p.on('console', (m) => { if (m.type() === 'error') logs.push(m.text().slice(0, 160)) })
await p.goto(base + '/', { waitUntil: 'domcontentloaded' }); await wait(1800)
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /start guided tour/i.test(n.innerText)); if (el) el.click() }); await wait(400)
await p.keyboard.press('Escape'); await wait(300)
await p.evaluate(() => { const el = document.querySelector('[data-tour="example-brief"]'); if (el) el.click() }); await wait(400)
await p.evaluate(() => { const el = document.querySelector('[data-tour="analyse"]'); if (el) el.click() })
for (let i = 0; i < 40; i++) { await wait(1500); if (await p.evaluate(() => !!document.querySelector('.s-req'))) break }
const open = async () => {
  await p.evaluate(() => { const el = document.querySelector('[data-tour="personas"]'); if (el) el.click() })
  await wait(8000)
}
const read = () => p.evaluate(() => ({
  open: (document.querySelector('.per-open') || {}).innerText || null,
  resolvedCards: document.querySelectorAll('.per-card[data-resolved="true"]').length,
  labels: [...document.querySelectorAll('.per-resolve')].map((b) => b.innerText),
}))
await open()
const before = await read()
await p.evaluate(() => { const el = document.querySelector('.per-resolve'); if (el) el.click() })
await wait(500)
const after = await read()
// close and reopen: the state must survive
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /^Close$/.test(n.innerText.trim())); if (el) el.click() })
await wait(600)
await open()
const reopened = await read()
await p.screenshot({ path: '/tmp/resolve.png' })
console.log(JSON.stringify({ before, after, reopened, logs }, null, 1))
await b.close()
