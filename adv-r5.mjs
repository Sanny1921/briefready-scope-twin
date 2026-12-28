import puppeteer from 'puppeteer-core'

const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const stamp = (what, extra) => console.log(`${new Date().toISOString().slice(11, 23)} ${what}${extra ? ' ' + JSON.stringify(extra) : ''}`)

const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: { width: 1280, height: 800 } })
const p = await b.newPage()
p.on('response', async (r) => {
  if (/\/api\/advisor/.test(r.url())) {
    let body = ''
    try { body = (await r.text()).slice(0, 400) } catch (e) { body = '<no body>' }
    stamp('ADVISOR RESP', { status: r.status(), body: body.replace(/\s+/g, ' ') })
  }
})
p.on('pageerror', (e) => stamp('PAGEERROR', { m: String(e.message).slice(0, 140) }))

await p.goto('https://briefready-scope-twin-1ccv.vercel.app/', { waitUntil: 'domcontentloaded' })
await wait(2200)
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /skip|explore on my own/i.test(n.innerText)); if (el) el.click() })
await wait(700)
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /use example brief/i.test(n.innerText)); if (el) el.click() })
await wait(600)
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /analyse brief/i.test(n.innerText)); if (el) el.click() })
for (let i = 0; i < 30; i++) { await wait(1500); if (await p.evaluate(() => document.querySelectorAll('[class*="req"]').length > 0)) break }
await wait(2500)

const picked = await p.evaluate(() => {
  const nodes = [...document.querySelectorAll('[class*="node"], [class*="card"], li, button')]
  const el = nodes.find((n) => /payment gateway/i.test(n.innerText || '') && (n.innerText || '').length < 160)
  if (!el) return null
  el.click()
  return el.innerText.replace(/\s+/g, ' ').slice(0, 60)
})
await wait(1800)
stamp('picked', picked)

const box = await p.evaluate(() => {
  const el = [...document.querySelectorAll('button')].find((n) => /could this be done another way|hide the alternatives/i.test(n.innerText))
  if (!el) return null
  const r = el.getBoundingClientRect()
  return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }
})
if (box) {
  await p.mouse.move(box.x, box.y); await wait(120); await p.mouse.down(); await wait(70); await p.mouse.up()
}
await wait(9000)
const after = await p.evaluate(() => ({
  blocks: document.querySelectorAll('.adv-block').length,
  options: document.querySelectorAll('.adv-option').length,
  panelText: (document.querySelector('.adv-block') || {}).innerText ? document.querySelector('.adv-block').innerText.replace(/\s+/g, ' ').slice(0, 200) : null,
  emptyish: document.querySelectorAll('.s-empty').length,
}))
stamp('after', after)
await p.screenshot({ path: '/tmp/adv-R5.png' })
try { await b.close() } catch { /* gone */ }
