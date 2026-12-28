import puppeteer from 'puppeteer-core'

const URL = 'https://briefready-scope-twin-1ccv.vercel.app/'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const log = (what, extra) => console.log(`${what}${extra !== undefined ? ' ' + JSON.stringify(extra) : ''}`)

for (const [w, h] of [[1280, 900], [390, 780]]) {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: { width: w, height: h } })
  const p = await b.newPage()
  await p.setCacheEnabled(false)
  await p.goto(URL, { waitUntil: 'domcontentloaded' })
  await wait(2200)
  await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /skip|explore on my own/i.test(n.innerText)); if (el) el.click() })
  await wait(600)
  const btn = await p.evaluate(() => {
    const el = document.querySelector('[aria-label="Open the user guide"]')
    if (!el) return null
    const r = el.getBoundingClientRect()
    return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }
  })
  if (btn) {
    await p.mouse.move(btn.x, btn.y); await wait(120)
    await p.mouse.down(); await wait(80); await p.mouse.up()
    await wait(1200)
  }
  const titles = await p.evaluate(() => [...document.querySelectorAll('.guide-section-head')].map((n) => n.innerText.replace(/\s+/g, ' ').trim()))
  log(`${w} sections`, titles)
  await p.screenshot({ path: `/tmp/guide-after-${w}.png` })

  // open the alternatives section and shoot it
  const opened = await p.evaluate(() => {
    const heads = [...document.querySelectorAll('.guide-section-head')]
    const target = heads.find((n) => /Ask what else would do the same job/i.test(n.innerText))
    if (!target) return null
    target.click()
    const r = target.getBoundingClientRect()
    return { top: Math.round(r.top) }
  })
  await wait(600)
  const scrolled = await p.evaluate(() => {
    const body = document.querySelector('.guide-drawer-body')
    const sec = [...document.querySelectorAll('.guide-section')].find((n) => /Ask what else/i.test(n.innerText))
    if (sec && body) body.scrollTop = sec.offsetTop - 8
    return sec ? sec.innerText.replace(/\n{2,}/g, '\n').slice(0, 900) : null
  })
  log(`${w} alternatives section`, { opened, text: scrolled })
  await p.screenshot({ path: `/tmp/guide-after-alt-${w}.png` })

  const scenarios = await p.evaluate(() => {
    const sec = [...document.querySelectorAll('.guide-section')].find((n) => /Keep, compare and promote/i.test(n.innerText))
    const body = document.querySelector('.guide-drawer-body')
    if (!sec || !body) return null
    const head = sec.querySelector('.guide-section-head')
    if (head && sec.getAttribute('data-open') !== 'true') head.click()
    body.scrollTop = sec.offsetTop - 8
    return sec.innerText.replace(/\n{2,}/g, '\n').slice(0, 900)
  })
  await wait(500)
  log(`${w} scenarios section`, { text: scenarios })
  await p.screenshot({ path: `/tmp/guide-after-scen-${w}.png` })
  await b.close()
}
