import puppeteer from 'puppeteer-core'
const URL = 'https://briefready-scope-twin-1ccv.vercel.app/'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const log = (w, e) => console.log(`${w}${e !== undefined ? ' ' + JSON.stringify(e) : ''}`)
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: { width: 1280, height: 900 } })
const p = await b.newPage()
await p.setCacheEnabled(false)
p.on('response', (r) => { if (/\/api\//.test(r.url())) log('  api', { path: r.url().split('/api/')[1], status: r.status() }) })
await p.goto(URL, { waitUntil: 'domcontentloaded' })
await wait(2000)
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /start guided tour/i.test(n.innerText)); if (el) el.click() })
await wait(2500)
log('after start', await p.evaluate(() => {
  const input = document.querySelector('[data-tour="brief-input"]') || document.querySelector('textarea')
  const btn = document.querySelector('[data-tour="analyse"]')
  const r = btn && btn.getBoundingClientRect()
  const tip = document.querySelector('.guide-tip')
  const tr = tip && tip.getBoundingClientRect()
  return {
    briefLength: input ? input.value.length : null,
    btn: r ? { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), w: Math.round(r.width) } : null,
    tip: tr ? { left: Math.round(tr.left), top: Math.round(tr.top), right: Math.round(tr.right), bottom: Math.round(tr.bottom) } : null,
    atBtn: r ? (document.elementFromPoint(Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2)) || {}).className : null,
    overlayAtBtn: r ? (() => { const el = document.elementFromPoint(Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2)); return el ? el.tagName + '.' + el.className : null })() : null,
  }
}))
const box = await p.evaluate(() => { const el = document.querySelector('[data-tour="analyse"]'); const r = el.getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) } })
await p.mouse.move(box.x, box.y); await wait(120); await p.mouse.down(); await wait(80); await p.mouse.up()
await wait(6000)
log('after click', await p.evaluate(() => ({
  nodes: document.querySelectorAll('.react-flow__node').length,
  eyebrow: (document.querySelector('[class*="guide-eyebrow"]') || {}).innerText,
  toast: (document.querySelector('.s-toast') || {}).innerText || null,
})))
await p.screenshot({ path: '/tmp/tour-debug.png' })
await b.close()
