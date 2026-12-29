import puppeteer from 'puppeteer-core'
const URL = 'https://briefready-scope-twin-1ccv.vercel.app/'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: { width: 1280, height: 900 } })
const p = await b.newPage()
await p.setCacheEnabled(false)
let block = false
await p.setRequestInterception(true)
p.on('request', (req) => {
  if (block && req.url().includes('/api/scenarios') && (req.postData() || '').includes('"list"')) {
    // a read that never answers, the way a timing-out store behaves
    setTimeout(() => { try { req.abort('timedout') } catch (e) {} }, 400)
    return
  }
  req.continue()
})
await p.goto(URL, { waitUntil: 'domcontentloaded' })
await wait(2200)
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /explore on my own|skip/i.test(n.innerText)); if (el) el.click() })
await wait(500)
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /use example brief/i.test(n.innerText)); if (el) el.click() })
await wait(500)
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /analyse brief/i.test(n.innerText)); if (el) el.click() })
await p.waitForSelector('.s-canvas', { timeout: 90000 }).catch(() => {})
await wait(3000)

block = true
const opened = await p.evaluate(() => {
  const more = document.querySelector('[aria-label="More actions"]')
  if (more) more.click()
  return Boolean(more)
})
await wait(600)
const picked = await p.evaluate(() => {
  const el = [...document.querySelectorAll('.s-menu button, [role="menu"] button')].find((n) => /^scenarios$/i.test((n.innerText || '').trim()))
  if (!el) return false
  el.click()
  return true
})
await wait(1500)
const early = await p.evaluate(() => {
  const t = document.body.innerText.replace(/\s+/g, ' ')
  return { notice: /did not come back|may be out of date/i.test(t), zero: /Saved scenarios · 0/.test(t), notRead: /Saved scenarios · not read/.test(t) }
})
await wait(4000)
const late = await p.evaluate(() => {
  const t = document.body.innerText.replace(/\s+/g, ' ')
  const stale = document.querySelector('.s-stale')
  const label = [...document.querySelectorAll('.s-sec-label')].map((n) => n.innerText.trim()).find((x) => /Saved scenarios/.test(x))
  return {
    stale: stale ? stale.innerText.replace(/\s+/g, ' ').slice(0, 200) : null,
    label,
    zeroShown: /Saved scenarios · 0/.test(t),
    lossWords: /lost|deleted|gone/i.test(t),
  }
})
console.log(JSON.stringify({ opened, picked, early, late }))
await p.screenshot({ path: '/tmp/scenarios-timeout.png' })
await b.close()
