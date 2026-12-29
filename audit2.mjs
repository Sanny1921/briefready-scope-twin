import puppeteer from 'puppeteer-core'
const URL = 'https://briefready-scope-twin-1ccv.vercel.app/'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage'] })

for (const W of [320, 768]) {
  const p = await b.newPage()
  await p.setViewport({ width: W, height: 720 })
  await p.setCacheEnabled(false)
  await p.goto(URL, { waitUntil: 'domcontentloaded' })
  await wait(2000)
  await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /explore on my own|skip/i.test(n.innerText)); if (el) el.click() })
  await wait(500)
  const before = await p.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }))
  const btn = await p.evaluate(() => {
    const el = [...document.querySelectorAll('button')].find((n) => /projects/i.test(n.getAttribute('aria-label') || '') || /projects/i.test(n.innerText))
    if (!el) return null
    el.setAttribute('data-probe', 'projects-btn')
    const r = el.getBoundingClientRect()
    return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), label: el.getAttribute('aria-label') }
  })
  if (btn) { await p.mouse.move(btn.x, btn.y); await wait(60); await p.mouse.down(); await wait(50); await p.mouse.up() }
  await wait(700)
  const after = await p.evaluate(() => {
    const menu = document.querySelector('.s-menu-projects')
    const r = menu ? menu.getBoundingClientRect() : null
    return {
      sw: document.documentElement.scrollWidth,
      iw: window.innerWidth,
      menu: r ? { left: Math.round(r.left), right: Math.round(r.right), w: Math.round(r.width) } : null,
      inside: r ? r.left >= 0 && r.right <= window.innerWidth : null,
      label: document.querySelector('[data-probe="projects-btn"]') ? document.querySelector('[data-probe="projects-btn"]').getAttribute('aria-label') : null,
    }
  })
  console.log('menu@' + W, JSON.stringify({ before, after }))
  await p.screenshot({ path: `/tmp/menu-${W}.png` })
  await p.close()
}

// rate field
const p = await b.newPage()
await p.setViewport({ width: 1280, height: 900 })
await p.goto(URL, { waitUntil: 'domcontentloaded' })
await wait(2000)
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /explore on my own|skip/i.test(n.innerText)); if (el) el.click() })
await wait(500)
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /use example brief/i.test(n.innerText)); if (el) el.click() })
await wait(500)
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /analyse brief/i.test(n.innerText)); if (el) el.click() })
await p.waitForSelector('.s-canvas', { timeout: 90000 }).catch(() => {})
await wait(2500)
const rate = await p.evaluate(() => {
  const el = document.querySelector('.s-foot-rate input') || document.querySelector('.s-rate input')
  if (!el) return null
  el.setAttribute('data-probe', 'rate')
  const r = el.getBoundingClientRect()
  return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), value: el.value }
})
console.log('rate before', JSON.stringify(rate))
if (rate) {
  await p.evaluate(() => { const el = document.querySelector('[data-probe="rate"]'); el.focus(); el.select() })
  await wait(200)
  await p.keyboard.press('Backspace')
  await wait(150)
  await p.type('[data-probe="rate"]', '-100', { delay: 40 })
}
await wait(600)
const rateAfter = await p.evaluate(() => {
  const el = document.querySelector('[data-probe="rate"]')
  const note = document.querySelector('.s-rate-note')
  const cost = document.querySelector('.s-foot-cost-value')
  return { value: el ? el.value : null, note: note ? note.innerText : null, cost: cost ? cost.innerText : null }
})
console.log('rate after', JSON.stringify(rateAfter))
await p.screenshot({ path: '/tmp/rate-1280.png' })
await b.close()
