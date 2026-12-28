import puppeteer from 'puppeteer-core'
const URL = 'https://briefready-scope-twin-1ccv.vercel.app/'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const log = (w, e) => console.log(`${w}${e !== undefined ? ' ' + JSON.stringify(e) : ''}`)
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: { width: 1280, height: 900 } })
const p = await b.newPage()
await p.setCacheEnabled(false)
p.on('request', (r) => { if (/\/api\//.test(r.url())) log('  req', r.url().split('/api/')[1]) })
await p.goto(URL, { waitUntil: 'domcontentloaded' })
await wait(2000)
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /start guided tour/i.test(n.innerText)); if (el) el.click() })
await wait(2500)
const before = await p.evaluate(() => {
  const btn = document.querySelector('[data-tour="analyse"]')
  const r = btn.getBoundingClientRect()
  const hit = document.elementFromPoint(Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2))
  return { rect: { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) }, hit: hit ? hit.tagName + '.' + hit.className : null, disabled: btn.disabled }
})
log('button', before)
const cx = before.rect.x + Math.round(before.rect.w / 2)
const cy = before.rect.y + Math.round(before.rect.h / 2)
await p.mouse.move(cx, cy); await wait(120)
await p.mouse.down(); await wait(80); await p.mouse.up()
await wait(6000)
log('after', await p.evaluate(() => ({
  nodes: document.querySelectorAll('.react-flow__node').length,
  eyebrow: (document.querySelector('[class*="guide-eyebrow"]') || {}).innerText,
  tip: (document.querySelector('[class*="guide-tip"]') || {}).innerText?.slice(0, 120) || null,
})))
await p.screenshot({ path: '/tmp/tour-debug3.png' })
await b.close()
