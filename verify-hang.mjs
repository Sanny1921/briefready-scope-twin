import puppeteer from 'puppeteer-core'

const URL = 'https://briefready-scope-twin-1ccv.vercel.app/'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const log = (what, extra) => console.log(`${new Date().toISOString().slice(11, 23)} ${what}${extra !== undefined ? ' ' + JSON.stringify(extra) : ''}`)

const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: { width: 390, height: 780 } })
const p = await b.newPage()
await p.setCacheEnabled(false)
let held = 0
let release = false
const heldReqs = []
await p.setRequestInterception(true)
p.on('request', (r) => {
  if (/\/api\/advisor/.test(r.url()) && !release) {
    held += 1
    heldReqs.push(r) // never answered: the stalled request from the photo
    log('  hold advisor', { call: held })
    return
  }
  r.continue()
})
await p.goto(URL, { waitUntil: 'domcontentloaded' })
await wait(2200)
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /skip|explore on my own/i.test(n.innerText)); if (el) el.click() })
await wait(600)
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /use example brief/i.test(n.innerText)); if (el) el.click() })
await wait(500)
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /analyse brief/i.test(n.innerText)); if (el) el.click() })
await p.waitForSelector('.react-flow__node', { timeout: 60000 }).catch(() => {})
await wait(3000)

const node = await p.evaluate(() => {
  for (const el of document.querySelectorAll('.react-flow__node')) {
    const r = el.getBoundingClientRect()
    const x = Math.round(r.left + r.width / 2)
    const y = Math.round(r.top + r.height / 2)
    if (x > 4 && x < window.innerWidth - 4 && y > 60 && y < window.innerHeight - 4 && document.elementFromPoint(x, y)?.closest('.react-flow__node') === el) return { x, y }
  }
  return null
})
if (node) {
  await p.mouse.move(node.x, node.y); await wait(120)
  await p.mouse.down(); await wait(90); await p.mouse.up()
  await wait(1800)
  const box = await p.evaluate(() => {
    const el = document.querySelector('.adv-toggle')
    if (!el) return null
    el.scrollIntoView({ block: 'center' })
    const r = el.getBoundingClientRect()
    return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }
  })
  if (box) {
    const t0 = Date.now()
    await p.mouse.move(box.x, box.y); await wait(100)
    await p.mouse.down(); await wait(80); await p.mouse.up()
    let slowAt = null, errorAt = null, shotSlow = false
    for (let i = 0; i < 40; i++) {
      await wait(400)
      const s = await p.evaluate(() => {
        const adv = document.querySelector('.adv')
        const text = adv ? adv.innerText.replace(/\s+/g, ' ') : ''
        return { slow: /Still fetching the options/.test(text), error: /did not arrive in time|could not be fetched/.test(text), options: document.querySelectorAll('.adv-option').length, text: text.slice(0, 160) }
      })
      if (s.slow && slowAt === null) {
        slowAt = Date.now() - t0
        await p.screenshot({ path: '/tmp/adv-hang-slow.png' })
        shotSlow = true
        log('slow line', { ms: slowAt, text: s.text })
      }
      if (s.error) { errorAt = Date.now() - t0; log('error line', { ms: errorAt, text: s.text }); break }
      if (s.options) { log('filled', { ms: Date.now() - t0, options: s.options }); break }
    }
    await p.screenshot({ path: '/tmp/adv-hang-error.png' })
    log('summary', { slowAt, errorAt, shotSlow, held })
    // and prove the retry works once the network behaves
    release = true
    const btn = await p.evaluate(() => {
      const el = [...document.querySelectorAll('button')].find((n) => /^try again$/i.test(n.innerText.trim()))
      if (!el) return null
      el.scrollIntoView({ block: 'center' })
      const r = el.getBoundingClientRect()
      return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }
    })
    if (btn) {
      await p.mouse.move(btn.x, btn.y); await wait(100)
      await p.mouse.down(); await wait(80); await p.mouse.up()
      for (let i = 0; i < 30; i++) {
        await wait(400)
        const n = await p.evaluate(() => document.querySelectorAll('.adv-option').length)
        if (n > 0) { log('retry filled', { options: n }); break }
      }
      await p.screenshot({ path: '/tmp/adv-hang-retry.png' })
    }
  }
}
await b.close()
