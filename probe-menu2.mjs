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
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /projects/i.test(n.getAttribute('aria-label') || '')); el.click() })
await wait(700)
const out = await p.evaluate(() => {
  const menu = document.querySelector('.s-menu-projects')
  const wrap = menu ? menu.closest('.s-menu-wrap') : null
  const top = document.querySelector('.s-top')
  const cs = menu ? getComputedStyle(menu) : null
  const cw = wrap ? getComputedStyle(wrap) : null
  const r = menu ? menu.getBoundingClientRect() : null
  const rt = top ? top.getBoundingClientRect() : null
  return {
    menu: r ? { l: Math.round(r.left), r: Math.round(r.right), w: Math.round(r.width), t: Math.round(r.top) } : null,
    css: cs ? { position: cs.position, left: cs.left, right: cs.right, width: cs.width, minWidth: cs.minWidth, maxWidth: cs.maxWidth, top: cs.top } : null,
    wrapPos: cw ? cw.position : null,
    top: rt ? { l: Math.round(rt.left), w: Math.round(rt.width), h: Math.round(rt.height) } : null,
    mq: window.matchMedia('(max-width: 900px)').matches,
    sw: document.documentElement.scrollWidth,
  }
})
console.log(JSON.stringify(out))
await p.screenshot({ path: `/tmp/menu2-${W}.png` })
await b.close()
