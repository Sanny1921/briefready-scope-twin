import puppeteer from 'puppeteer-core'
const URL = 'https://briefready-scope-twin-1ccv.vercel.app/'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: { width: 390, height: 780 } })
const p = await b.newPage()
await p.setCacheEnabled(false)
await p.goto(URL, { waitUntil: 'domcontentloaded' })
await wait(2000)
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /skip|explore on my own/i.test(n.innerText)); if (el) el.click() })
await wait(500)
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /use example brief/i.test(n.innerText)); if (el) el.click() })
await wait(400)
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /analyse brief/i.test(n.innerText)); if (el) el.click() })

const toast = await (async () => {
  for (let i = 0; i < 60; i++) {
    const t = await p.evaluate(() => {
      const el = document.querySelector('.s-toast')
      if (!el) return null
      const r = el.getBoundingClientRect()
      const cs = getComputedStyle(el)
      return { text: el.innerText.slice(0, 50), top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right), cssTop: cs.top, cssBottom: cs.bottom, pos: cs.position, vh: window.innerHeight, aboveFold: r.bottom < window.innerHeight * 0.35 }
    })
    if (t) return t
    await wait(500)
  }
  return null
})()
console.log('toast at 390', JSON.stringify(toast))
await p.screenshot({ path: '/tmp/toast-390.png' })
await p.waitForSelector('.react-flow__node', { timeout: 60000 }).catch(() => {})
await wait(2500)
const btn = await p.evaluate(() => {
  const el = [...document.querySelectorAll('button')].find((n) => /try one/i.test(n.innerText))
  if (!el) return null
  el.scrollIntoView({ block: 'center' })
  const r = el.getBoundingClientRect()
  return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }
})
await wait(900)
if (btn) { await p.mouse.move(btn.x, btn.y); await wait(90); await p.mouse.down(); await wait(70); await p.mouse.up() }
await wait(1400)
const state = await p.evaluate(() => {
  const pop = document.querySelector('.s-tryone-pop')
  const t = document.querySelector('.s-toast')
  const tr = t ? t.getBoundingClientRect() : null
  if (!pop) return { open: false, toast: tr ? { top: Math.round(tr.top), bottom: Math.round(tr.bottom) } : null }
  const r = pop.getBoundingClientRect()
  const items = [...pop.querySelectorAll('.s-tryone-item')].map((n) => { const ir = n.getBoundingClientRect(); return { text: n.innerText.slice(0, 24), inside: ir.top >= 0 && ir.bottom <= window.innerHeight && ir.left >= 0 && ir.right <= window.innerWidth } })
  return { open: true, pop: { left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), bottom: Math.round(r.bottom) }, count: items.length, allInside: items.every((i) => i.inside), items, toast: tr ? { top: Math.round(tr.top), bottom: Math.round(tr.bottom) } : null }
})
console.log('tryone at 390', JSON.stringify(state))
await p.screenshot({ path: '/tmp/tryone-390.png' })
await b.close()
