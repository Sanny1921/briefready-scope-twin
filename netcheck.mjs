import puppeteer from 'puppeteer-core'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const URL = 'https://briefready-scope-twin-1ccv.vercel.app/'
const BRIEF = 'E-commerce website with user authentication, product listings, shopping cart and checkout. Subscription payments with recurring billing for the monthly coffee box.'
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: { width: 1440, height: 900 } })
const p = await b.newPage()
p.on('console', (m) => console.log('CONSOLE', m.type(), m.text().slice(0, 200)))
p.on('response', async (r) => {
  if (!r.url().includes('/api/')) return
  let body = ''
  try { body = (await r.text()).slice(0, 400) } catch (e) { body = '<no body>' }
  console.log('RESP', r.status(), r.url().replace('https://briefready-scope-twin-1ccv.vercel.app', ''), body.replace(/\s+/g, ' '))
})
await p.evaluateOnNewDocument(() => localStorage.setItem('briefready:tour:v1', JSON.stringify({ visited: true, completed: true })))
await p.goto(URL, { waitUntil: 'domcontentloaded' })
await wait(1500)
await p.type('#brief-input', BRIEF)
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((x) => /analyse brief/i.test(x.innerText)); if (el) el.click() })
for (let i = 0; i < 60; i += 1) { if (await p.evaluate(() => document.querySelectorAll('.s-req').length > 0)) break; await wait(500) }
console.log('REQS', await p.evaluate(() => document.querySelectorAll('.s-req').length))
await wait(3000)
await b.close()
