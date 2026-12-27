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
const out = {}
out.addonsButton = await p.evaluate(() => [...document.querySelectorAll('button')].some((n) => /^Add-ons$/.test(n.innerText.trim())))
await p.waitForFunction(() => !!document.querySelector('[data-tour="change-input"]'), { timeout: 20000 })
out.changeValue = await p.evaluate(() => {
  const el = document.querySelector('[data-tour="change-input"]')
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
  setter.call(el, 'Let customers pay with UPI at checkout')
  el.dispatchEvent(new Event('input', { bubbles: true }))
  return el.value
})
await wait(500)
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /simulate impact/i.test(n.innerText)); if (el) el.click() })
await p.waitForFunction(() => /baseline unchanged/i.test(document.body.innerText), { timeout: 60000 })
out.diag = await p.evaluate(() => ({ hasSave: !!document.querySelector('.save-scenario'), sheets: [...document.querySelectorAll('.s-sheet')].map((n) => n.innerText.slice(0, 60)), tail: document.body.innerText.replace(/\s+/g, ' ').slice(-320) }))
console.log('DIAG', JSON.stringify(out.diag))
out.saveBlock = await p.evaluate(() => ({ buttons: [...document.querySelectorAll('button')].map((n) => n.innerText.trim()).filter((t) => /scenario/i.test(t)) }))
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /^Save to Scenarios$/.test(n.innerText.trim())); if (el) el.click() })
await wait(10000)
out.afterSave = await p.evaluate(() => ({ buttons: [...document.querySelectorAll('button')].map((n) => n.innerText.trim()).filter((t) => /scenario|Saved/i.test(t)), notice: (document.querySelector('.s-toast') || {}).innerText || null }))
await p.screenshot({ path: '/tmp/save-scenario.png' })
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /discard simulation/i.test(n.innerText)); if (el) el.click() })
await wait(1500)
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /^Scenarios$/.test(n.innerText.trim())); if (el) el.click() })
await wait(11000)
out.scenarios = await p.evaluate(() => {
  const label = [...document.querySelectorAll('.s-sec-label')].map((n) => n.innerText).join(' | ')
  const rows = [...document.querySelectorAll('.proj-item')].map((n) => n.innerText.replace(/\s+/g, ' ').slice(0, 90))
  return { label, rows }
})
await p.screenshot({ path: '/tmp/scenarios-after-discard.png' })
console.log(JSON.stringify({ out, logs }, null, 1))
await b.close()
