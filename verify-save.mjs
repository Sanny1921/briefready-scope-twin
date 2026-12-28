import puppeteer from 'puppeteer-core'

const URL = 'https://briefready-scope-twin-1ccv.vercel.app/'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const log = (what, extra) => console.log(`${new Date().toISOString().slice(11, 23)} ${what}${extra !== undefined ? ' ' + JSON.stringify(extra) : ''}`)

const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: { width: 1280, height: 900 } })
const p = await b.newPage()
await p.setCacheEnabled(false)
let t = 0
p.on('request', (r) => { if (/\/api\//.test(r.url())) { t = Date.now(); log('  req', r.url().split('/api/')[1]) } })
p.on('response', (r) => { if (/\/api\//.test(r.url())) log('  res', { path: r.url().split('/api/')[1], status: r.status(), ms: Date.now() - t }) })

await p.goto(URL, { waitUntil: 'domcontentloaded' })
await wait(2000)
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /skip|explore on my own/i.test(n.innerText)); if (el) el.click() })
await wait(500)
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /use example brief/i.test(n.innerText)); if (el) el.click() })
await wait(400)
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /analyse brief/i.test(n.innerText)); if (el) el.click() })
await p.waitForSelector('.react-flow__node', { timeout: 45000 }).catch(() => {})
// give the server save time to land, then simulate and save a scenario
await wait(9000)

await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /try one/i.test(n.innerText)); if (el) el.click() })
await wait(1500)
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /simulate impact/i.test(n.innerText)); if (el) el.click() })
await wait(6000)
await p.screenshot({ path: '/tmp/save-1.png' })

const field = await p.evaluate(() => {
  const input = document.querySelector('.save-scenario input')
  if (!input) return { found: false, note: (document.querySelector('.save-scenario') || {}).innerText || null }
  input.scrollIntoView({ block: 'center' })
  const r = input.getBoundingClientRect()
  return { found: true, x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), note: (document.querySelector('.save-scenario') || {}).innerText?.slice(0, 160) }
})
log('save field', field)
if (field.found) {
  await p.mouse.click(field.x, field.y)
  await p.keyboard.type('Spacing proof run')
  await wait(300)
  const btn = await p.evaluate(() => {
    const el = [...document.querySelectorAll('button')].find((n) => /save to scenarios/i.test(n.innerText))
    if (!el) return null
    const r = el.getBoundingClientRect()
    return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), disabled: el.disabled }
  })
  log('save button', btn)
  if (btn) {
    await p.mouse.move(btn.x, btn.y); await wait(100)
    await p.mouse.down(); await wait(80); await p.mouse.up()
    for (let i = 0; i < 40; i++) {
      await wait(500)
      const txt = await p.evaluate(() => (document.querySelector('.save-scenario') || {}).innerText || '')
      if (/Saved as/.test(txt)) { log('saved', { text: txt.replace(/\s+/g, ' ').slice(0, 160) }); break }
      if (i === 39) log('not saved in 20s', { text: txt.replace(/\s+/g, ' ').slice(0, 200) })
    }
  }
}
await p.screenshot({ path: '/tmp/save-2.png' })

// now the Scenarios sheet
await p.evaluate(() => { const el = document.querySelector('[aria-label="More actions"]'); if (el) el.click() })
await wait(800)
await p.evaluate(() => { const el = [...document.querySelectorAll('button, [role="menuitem"]')].find((n) => /^scenarios$/i.test((n.innerText || '').trim())); if (el) el.click() })
await wait(5000)
const sheet = await p.evaluate(() => {
  const el = [...document.querySelectorAll('*')].find((n) => /Scenarios/.test(n.innerText || '') && n.querySelector && n.querySelector('button'))
  const rows = [...document.querySelectorAll('*')].filter((n) => /Promote to the plan|SAVED SCENARIOS/i.test(n.innerText || '')).map((n) => n.innerText.replace(/\s+/g, ' ').slice(0, 120))
  return { rows: [...new Set(rows)].slice(0, 4) }
})
log('scenarios sheet', sheet)
await p.screenshot({ path: '/tmp/save-3.png' })
await b.close()
