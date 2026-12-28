import puppeteer from 'puppeteer-core'

const URL = 'https://briefready-scope-twin-1ccv.vercel.app/'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const log = (what, extra) => console.log(`${new Date().toISOString().slice(11, 23)} ${what}${extra !== undefined ? ' ' + JSON.stringify(extra) : ''}`)

const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: { width: 1280, height: 900 } })
const p = await b.newPage()
await p.setCacheEnabled(false)
await p.goto(URL, { waitUntil: 'domcontentloaded' })
await wait(2000)
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /skip|explore on my own/i.test(n.innerText)); if (el) el.click() })
await wait(500)
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /use example brief/i.test(n.innerText)); if (el) el.click() })
await wait(400)
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /analyse brief/i.test(n.innerText)); if (el) el.click() })
await p.waitForSelector('.react-flow__node', { timeout: 45000 }).catch(() => {})
await wait(3000)

const node = await p.evaluate(() => {
  for (const el of document.querySelectorAll('.react-flow__node')) {
    const r = el.getBoundingClientRect()
    const x = Math.round(r.left + r.width / 2)
    const y = Math.round(r.top + r.height / 2)
    if (x > 4 && x < window.innerWidth - 4 && y > 60 && y < window.innerHeight - 4 && document.elementFromPoint(x, y)?.closest('.react-flow__node') === el) return { id: el.getAttribute('data-id'), x, y }
  }
  return null
})
log('node', node)
if (node) {
  await p.mouse.move(node.x, node.y); await wait(120)
  await p.mouse.down(); await wait(90); await p.mouse.up()
  await wait(1500)
  const box = await p.evaluate(() => {
    const el = document.querySelector('.adv-toggle')
    if (!el) return null
    const r = el.getBoundingClientRect()
    return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }
  })
  if (box) {
    await p.mouse.move(box.x, box.y); await wait(100)
    await p.mouse.down(); await wait(80); await p.mouse.up()
    await wait(2800)
    const state = await p.evaluate(() => {
      const adv = document.querySelector('.adv')
      const toggle = document.querySelector('.adv-toggle')
      const conf = document.querySelector('.s-conf')
      const track = document.querySelector('.s-conf-track')
      const aside = document.querySelector('.s-insp')
      const body = document.querySelector('.s-insp-body')
      const scroller = body && body.scrollHeight > body.clientHeight ? body : aside
      const sr = scroller.getBoundingClientRect()
      const st = getComputedStyle(scroller)
      const contentTop = sr.top + scroller.clientTop + (parseFloat(st.paddingTop) || 0)
      const ar = adv.getBoundingClientRect()
      const tr = track.getBoundingClientRect()
      const cr = conf.getBoundingClientRect()
      return {
        scroller: scroller.className,
        contentTop: Math.round(contentTop),
        advTop: Math.round(ar.top),
        toggleTop: Math.round(toggle.getBoundingClientRect().top),
        confTop: Math.round(cr.top), confBottom: Math.round(cr.bottom),
        trackTop: Math.round(tr.top), trackBottom: Math.round(tr.bottom),
        trackVisible: tr.bottom > contentTop + 1,
        options: document.querySelectorAll('.adv-option').length,
      }
    })
    log('rail', state)
    await p.screenshot({ path: '/tmp/rail-final.png' })
  }
}
await b.close()
