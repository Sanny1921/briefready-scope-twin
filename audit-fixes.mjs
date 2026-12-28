import puppeteer from 'puppeteer-core'
const W = Number(process.argv[2] || 1280)
const H = W < 500 ? 780 : 900
const URL = 'https://briefready-scope-twin-1ccv.vercel.app/'
const LOREM = 'Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur.'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: { width: W, height: H } })
const p = await b.newPage()
await p.setCacheEnabled(false)
await p.goto(URL, { waitUntil: 'domcontentloaded' })
await wait(2200)
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /explore on my own|skip/i.test(n.innerText)); if (el) el.click() })
await wait(600)

// A: the lorem brief
const box = await p.$('#brief-input')
await box.click()
await p.type('#brief-input', LOREM, { delay: 1 })
await wait(300)
const analyse = await p.evaluate(() => { const el = document.querySelector('[data-tour="analyse"]'); const r = el.getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), disabled: el.disabled } })
console.log('analyse button', JSON.stringify(analyse))
await p.mouse.move(analyse.x, analyse.y); await wait(60); await p.mouse.down(); await wait(50); await p.mouse.up()

let sawCanvas = false, sawEmpty = false, sawStage2 = false, sawQuote = false, readingShot = false
const samples = []
for (let i = 0; i < 120; i++) {
  const snap = await p.evaluate(() => ({
    canvas: Boolean(document.querySelector('.s-canvas')),
    empty: document.body.innerText.includes('No dependency links found'),
    states: [...document.querySelectorAll('.s-step')].map((li) => li.dataset.state),
    done: Boolean(document.querySelector('[data-tour="empty-read"]')),
    failed: Boolean(document.querySelector('.failure, [data-tour="failure"]')),
    status: (document.querySelector('.pipeline-label') || {}).innerText || '',
  }))
  if (snap.canvas) sawCanvas = true
  if (snap.empty) sawEmpty = true
  if (snap.states[1] === 'done') sawStage2 = true
  if (i % 4 === 0) samples.push(snap.states.join(','))
  if (!readingShot && i === 3) { await p.screenshot({ path: `/tmp/reading-${W}.png` }); readingShot = true }
  if (snap.done || snap.failed) { console.log('stopped at sample', i, JSON.stringify(snap)); break }
  await wait(400)
}
const panel = await p.evaluate(() => {
  const el = document.querySelector('[data-tour="empty-read"]')
  if (!el) return null
  return {
    heading: el.querySelector('h2') ? el.querySelector('h2').innerText : '',
    note: el.querySelector('.section-desc') ? el.querySelector('.section-desc').innerText : '',
    proposals: [...el.querySelectorAll('.s-proposals li')].map((li) => li.innerText.replace(/\n/g, ' | ')),
    quotes: [...el.querySelectorAll('blockquote, .s-quote')].map((q) => q.innerText),
  }
})
console.log('lorem', JSON.stringify({ sawCanvas, sawEmpty, sawStage2, panel, steps: samples.slice(0, 6) }))
await p.screenshot({ path: `/tmp/audit-lorem-${W}.png` })

// B: the short brief
const back = await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /paste a different brief/i.test(n.innerText)); if (!el) return null; const r = el.getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) } })
if (back) { await p.mouse.move(back.x, back.y); await wait(60); await p.mouse.down(); await wait(50); await p.mouse.up() }
await wait(900)
const box2 = await p.$('#brief-input')
if (box2) {
  await box2.click()
  await p.keyboard.down('Control'); await p.keyboard.press('KeyA'); await p.keyboard.up('Control')
  await p.keyboard.press('Backspace')
  await p.type('#brief-input', 'hello world', { delay: 2 })
}
await wait(500)
const short = await p.evaluate(() => {
  const btn = document.querySelector('[data-tour="analyse"]')
  const help = document.getElementById('analyse-needs')
  return { disabled: btn ? btn.disabled : null, helper: help ? help.innerText : null, title: btn ? btn.getAttribute('title') : null }
})
console.log('short brief', JSON.stringify(short))
await p.screenshot({ path: `/tmp/audit-short-${W}.png` })
await b.close()
