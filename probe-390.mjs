import puppeteer from 'puppeteer-core'

const URL = 'https://briefready-scope-twin-1ccv.vercel.app/'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const log = (what, extra) => console.log(`${new Date().toISOString().slice(11, 23)} ${what}${extra !== undefined ? ' ' + JSON.stringify(extra) : ''}`)

const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: { width: 390, height: 780 } })
const p = await b.newPage()
await p.setCacheEnabled(false)
p.on('request', (r) => { if (/\/api\//.test(r.url())) log('  req', r.url().split('/api/')[1]) })
p.on('requestfailed', (r) => { if (/\/api\//.test(r.url())) log('  reqfailed', { path: r.url().split('/api/')[1], err: r.failure()?.errorText }) })
p.on('response', (r) => { if (/\/api\//.test(r.url())) log('  res', { path: r.url().split('/api/')[1], status: r.status() }) })

await p.goto(URL, { waitUntil: 'domcontentloaded' })
await wait(2000)
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /skip|explore on my own/i.test(n.innerText)); if (el) el.click() })
await wait(500)
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /use example brief/i.test(n.innerText)); if (el) el.click() })
await wait(400)
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /analyse brief/i.test(n.innerText)); if (el) el.click() })
await p.waitForSelector('.react-flow__node', { timeout: 45000 }).catch(() => {})
await wait(4000)
await p.screenshot({ path: '/tmp/m390-top.png', fullPage: false })

// what can be clicked to open a requirement at 390?
const controls = await p.evaluate(() => {
  const out = []
  document.querySelectorAll('button, [role="button"]').forEach((el) => {
    const t = (el.innerText || el.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ')
    if (!t) return
    const r = el.getBoundingClientRect()
    out.push({ t: t.slice(0, 44), x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), vis: r.width > 0 && r.height > 0 })
  })
  return out
})
log('controls', controls.slice(0, 40))

const fullH = await p.evaluate(() => document.body.scrollHeight)
log('page', { fullH, vh: window.innerHeight })
await p.screenshot({ path: '/tmp/m390-full.png', fullPage: true })
await b.close()
