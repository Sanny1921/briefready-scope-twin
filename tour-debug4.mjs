import puppeteer from 'puppeteer-core'
const URL = 'https://briefready-scope-twin-1ccv.vercel.app/'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const log = (w, e) => console.log(`${w}${e !== undefined ? ' ' + JSON.stringify(e) : ''}`)
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: { width: 1280, height: 900 } })
const p = await b.newPage()
await p.setCacheEnabled(false)
p.on('response', (r) => { if (/\/api\/advisor/.test(r.url())) log('  advisor api', r.status()) })
p.on('requestfailed', (r) => { if (/\/api\//.test(r.url())) log('  failed', r.url()) })
await p.goto(URL, { waitUntil: 'domcontentloaded' })
await wait(2000)
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /start guided tour/i.test(n.innerText)); if (el) el.click() })
await wait(2500)
const clickAt = async (sel) => {
  const box = await p.evaluate((s) => { const el = document.querySelector(s); if (!el) return null; const r = el.getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) } }, sel)
  if (!box) return null
  await p.mouse.move(box.x, box.y); await wait(100); await p.mouse.down(); await wait(70); await p.mouse.up()
  return box
}
await clickAt('[data-tour="analyse"]')
await wait(7000)
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /^next$/i.test(n.innerText.trim())); if (el) el.click() })
await wait(1200)
// select a node
const node = await p.evaluate(() => { for (const el of document.querySelectorAll('.react-flow__node')) { const r = el.getBoundingClientRect(); const x = Math.round(r.left + r.width/2); const y = Math.round(r.top + r.height/2); if (x>4 && x<window.innerWidth-4 && y>60 && y<window.innerHeight-4 && document.elementFromPoint(x,y)?.closest('.react-flow__node')===el) return {x,y} } return null })
if (node) { await p.mouse.move(node.x, node.y); await wait(100); await p.mouse.down(); await wait(70); await p.mouse.up() }
await wait(2500)
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /^next$/i.test(n.innerText.trim())); if (el) el.click() })
await wait(1500)
log('before toggle', await p.evaluate(() => ({
  eyebrow: (document.querySelector('[class*="guide-eyebrow"]') || {}).innerText,
  toggle: !!document.querySelector('.adv-toggle'),
  expanded: document.querySelector('.adv-toggle')?.getAttribute('aria-expanded'),
  pointer: (document.querySelector('.guide-pointer') || {}).getBoundingClientRect ? (() => { const r = document.querySelector('.guide-pointer').getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top) } })() : null,
})))
const box = await clickAt('.adv-toggle')
log('clicked toggle at', box)
await wait(4000)
log('after toggle', await p.evaluate(() => ({
  expanded: document.querySelector('.adv-toggle')?.getAttribute('aria-expanded'),
  options: document.querySelectorAll('.adv-option').length,
  blocks: document.querySelectorAll('.adv-block').length,
  advText: (document.querySelector('.adv') || {}).innerText?.replace(/\s+/g, ' ').slice(0, 160) || null,
  panelHook: !!document.querySelector('[data-tour="advisor-panel"]'),
})))
await p.screenshot({ path: '/tmp/tour-debug4.png' })
await b.close()
