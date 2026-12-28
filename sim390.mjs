import puppeteer from 'puppeteer-core'
const URL = 'https://briefready-scope-twin-1ccv.vercel.app/'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const log = (w, e) => console.log(`${w}${e !== undefined ? ' ' + JSON.stringify(e) : ''}`)
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: { width: 390, height: 780 } })
const p = await b.newPage()
await p.setCacheEnabled(false)
await p.goto(URL, { waitUntil: 'domcontentloaded' })
await wait(2000)
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /start guided tour/i.test(n.innerText)); if (el) el.click() })
await wait(2200)
const press = async (sel) => {
  const box = await p.evaluate((s) => { const el = document.querySelector(s); if (!el) return null; el.scrollIntoView({ block: 'center' }); const r = el.getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) } }, sel)
  if (!box) return null
  await wait(500)
  await p.mouse.move(box.x, box.y); await wait(90); await p.mouse.down(); await wait(70); await p.mouse.up()
  return box
}
await press('[data-tour="example-brief"]'); await wait(1500)
await press('[data-tour="analyse"]'); await wait(7000)
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /^next$/i.test(n.innerText.trim())); if (el) el.click() })
await wait(1000)
const node = await p.evaluate(() => { for (const el of document.querySelectorAll('.react-flow__node')) { const r = el.getBoundingClientRect(); const x = Math.round(r.left+r.width/2); const y = Math.round(r.top+r.height/2); if (x>4&&x<window.innerWidth-4&&y>60&&y<window.innerHeight-4&&document.elementFromPoint(x,y)?.closest('.react-flow__node')===el) return {x,y} } return null })
if (node) { await p.mouse.move(node.x, node.y); await wait(90); await p.mouse.down(); await wait(70); await p.mouse.up() }
await wait(2200)
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /^next$/i.test(n.innerText.trim())); if (el) el.click() })
await wait(1200)
await press('[data-tour="advisor"]'); await wait(4000)
log('at simulate step', await p.evaluate(() => {
  const btn = document.querySelector('[data-tour="simulate-button"]')
  const card = document.querySelector('.guide-card')
  const br = btn && btn.getBoundingClientRect()
  const cr = card && card.getBoundingClientRect()
  const x = br ? Math.round(br.left + br.width / 2) : 0
  const y = br ? Math.round(br.top + br.height / 2) : 0
  const hit = br ? document.elementFromPoint(x, y) : null
  return {
    button: br ? { x, y, top: Math.round(br.top), bottom: Math.round(br.bottom), w: Math.round(br.width) } : null,
    card: cr ? { top: Math.round(cr.top), bottom: Math.round(cr.bottom) } : null,
    hit: hit ? hit.tagName + '.' + (hit.className || '').toString().slice(0, 40) : null,
    disabled: btn ? btn.disabled : null,
    change: document.querySelector('[data-tour="change-input"]')?.value.slice(0, 30),
    eyebrow: (document.querySelector('.guide-eyebrow') || {}).innerText,
  }
}))
const box = await press('[data-tour="simulate-button"]')
await wait(6000)
log('after press', { box, state: await p.evaluate(() => ({ sim: !!document.querySelector('[data-tour="impact"]'), eyebrow: (document.querySelector('.guide-eyebrow') || {}).innerText })) })
await p.screenshot({ path: '/tmp/sim390.png' })
await b.close()
