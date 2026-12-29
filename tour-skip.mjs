import puppeteer from 'puppeteer-core'
const URL = 'https://briefready-scope-twin-1ccv.vercel.app/'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: { width: 1280, height: 900 } })
const p = await b.newPage()
await p.setCacheEnabled(false)
await p.goto(URL, { waitUntil: 'domcontentloaded' })
await p.evaluate(() => window.localStorage.clear())
await p.reload({ waitUntil: 'domcontentloaded' })
await wait(2600)
const started = await p.evaluate(() => {
  const btn = [...document.querySelectorAll('button')].find((n) => /start the tour|start guided tour/i.test(n.innerText))
  if (!btn) return [...document.querySelectorAll('button')].map((n) => n.innerText).filter(Boolean).slice(0, 10).join(' / ')
  btn.click()
  return btn.innerText
})
await wait(1500)
const read = () => p.evaluate(() => {
  const e = document.querySelector('.guide-eyebrow'); const t = document.querySelector('.guide-title')
  const c = document.querySelector('.guide-count')
  return { eyebrow: e ? e.innerText : null, title: t ? t.innerText : null, count: c ? c.innerText : null }
})
const one = await read()
console.log('started', started, 'step 1', JSON.stringify(one))
await p.screenshot({ path: '/tmp/tour-skip-before.png' })
const skipped = await p.evaluate(() => {
  const btn = [...document.querySelectorAll('button')].find((n) => /skip this step/i.test(n.innerText))
  if (!btn) return false
  btn.click(); return true
})
await wait(1800)
const two = await read()
console.log('skipped', skipped, 'after skip', JSON.stringify(two))
await p.screenshot({ path: '/tmp/tour-skip-after.png' })
await b.close()
