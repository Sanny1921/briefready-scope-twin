import puppeteer from 'puppeteer-core'

const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const stamp = (what, extra) => console.log(`${new Date().toISOString().slice(11, 23)} ${what}${extra ? ' ' + JSON.stringify(extra) : ''}`)

const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } })
const p = await b.newPage()
await p.setCacheEnabled(false)
p.on('pageerror', (e) => stamp('PAGEERROR', { m: String(e.message).slice(0, 120) }))

await p.goto('https://briefready-scope-twin-1ccv.vercel.app/', { waitUntil: 'domcontentloaded' })
await wait(2200)
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /skip|explore on my own/i.test(n.innerText)); if (el) el.click() })
await wait(700)
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /use example brief/i.test(n.innerText)); if (el) el.click() })
await wait(600)
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /analyse brief/i.test(n.innerText)); if (el) el.click() })
for (let i = 0; i < 30; i++) { await wait(1500); if (await p.evaluate(() => document.querySelectorAll('[class*="req"]').length > 0)) break }
await wait(2500)

// open the requirements drawer if the list is behind a button on the phone
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /^Requirements/i.test(n.innerText.trim())); if (el) el.click() })
await wait(1200)
await p.evaluate(() => {
  const nodes = [...document.querySelectorAll('[class*="node"], [class*="card"], li, button')]
  const el = nodes.find((n) => /payment gateway/i.test(n.innerText || '') && (n.innerText || '').length < 160)
  if (el) el.click()
})
await wait(1800)

const box = await p.evaluate(() => {
  const el = [...document.querySelectorAll('button')].find((n) => /could this be done another way|hide the alternatives/i.test(n.innerText))
  if (!el) return null
  const r = el.getBoundingClientRect()
  return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }
})
if (box) { await p.mouse.move(box.x, box.y); await wait(120); await p.mouse.down(); await wait(70); await p.mouse.up() }
await wait(9000)

const styles = await p.evaluate(() => {
  const pick = (sel) => {
    const el = document.querySelector(sel)
    if (!el) return null
    const cs = getComputedStyle(el)
    return { display: cs.display, marginTop: cs.marginTop, fontWeight: cs.fontWeight }
  }
  const css = [...document.styleSheets].map((s) => s.href || 'inline').filter(Boolean)
  return {
    level: pick('.adv-level'),
    levelCopy: pick('.adv-level-copy'),
    axisLabel: pick('.adv-axis-label'),
    delta: pick('.adv-delta'),
    option: pick('.adv-option'),
    sheets: css,
    text: (document.querySelector('.adv-block') || {}).innerText?.replace(/\s+/g, ' ').slice(0, 200) || null,
  }
})
stamp('styles', styles)
await p.screenshot({ path: '/tmp/mob-advisor.png', fullPage: false })
try { await b.close() } catch { /* gone */ }
