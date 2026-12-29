import puppeteer from 'puppeteer-core'
const URL = 'https://briefready-scope-twin-1ccv.vercel.app/'
const W = Number(process.argv[2] || 320)
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: { width: W, height: 720 } })
const p = await b.newPage()
await p.setCacheEnabled(false)
await p.goto(URL, { waitUntil: 'domcontentloaded' })
await wait(2200)
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /explore on my own|skip/i.test(n.innerText)); if (el) el.click() })
await wait(600)
const info = await p.evaluate(() => {
  const el = [...document.querySelectorAll('button')].find((n) => /projects/i.test(n.getAttribute('aria-label') || ''))
  const r = el.getBoundingClientRect()
  const cx = Math.round(r.left + r.width / 2), cy = Math.round(r.top + r.height / 2)
  const hit = document.elementFromPoint(cx, cy)
  return { rect: { l: Math.round(r.left), t: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) }, cx, cy, hit: hit ? (hit.tagName + '.' + hit.className) : null }
})
console.log('btn', JSON.stringify(info))
await p.mouse.move(info.cx, info.cy); await wait(80); await p.mouse.down(); await wait(70); await p.mouse.up()
await wait(800)
const after = await p.evaluate(() => {
  const menu = document.querySelector('.s-menu')
  const r = menu ? menu.getBoundingClientRect() : null
  const btn = [...document.querySelectorAll('button')].find((n) => /projects/i.test(n.getAttribute('aria-label') || ''))
  return { open: Boolean(menu), cls: menu ? menu.className : null, rect: r ? { l: Math.round(r.left), r: Math.round(r.right), w: Math.round(r.width) } : null, sw: document.documentElement.scrollWidth, iw: window.innerWidth, expanded: btn ? btn.getAttribute('aria-expanded') : null }
})
console.log('after', JSON.stringify(after))
await p.screenshot({ path: `/tmp/menu-${W}.png` })
await b.close()
