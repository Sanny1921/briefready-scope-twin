import puppeteer from 'puppeteer-core'
const URL = 'https://briefready-scope-twin-1ccv.vercel.app/'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: { width: 1280, height: 900 } })
const p = await b.newPage()
await p.setCacheEnabled(false)
await p.goto(URL, { waitUntil: 'domcontentloaded' })
await wait(2200)
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /explore on my own|skip/i.test(n.innerText)); if (el) el.click() })
await wait(500)
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /use example brief/i.test(n.innerText)); if (el) el.click() })
await wait(500)
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /analyse brief/i.test(n.innerText)); if (el) el.click() })
await p.waitForSelector('.s-canvas', { timeout: 90000 }).catch(() => {})
await wait(3000)

const openMenu = async (label) => {
  await p.evaluate(() => { const m = document.querySelector('[aria-label="More actions"]'); if (m) m.click() })
  await wait(600)
  await p.evaluate((l) => {
    const el = [...document.querySelectorAll('.s-menu button, [role="menu"] button')].find((n) => new RegExp('^' + l + '$', 'i').test((n.innerText || '').trim()))
    if (el) el.click()
  }, label)
  await wait(1500)
}

await openMenu('Scenarios')
const scen = await p.evaluate(() => {
  const sheet = document.querySelector('.s-sheet')
  if (!sheet) return null
  const closes = [...sheet.querySelectorAll('button')].filter((n) => /^close$/i.test((n.innerText || '').trim()))
  return { closes: closes.length, titles: [document.querySelector('.s-sheet-top h2') ? document.querySelector('.s-sheet-top h2').innerText : null] }
})
console.log('scenarios sheet', JSON.stringify(scen))
await p.screenshot({ path: '/tmp/final-scenarios.png' })

// close it with the one control, then open Share
await p.evaluate(() => { const s = document.querySelector('.s-sheet'); const c = s && [...s.querySelectorAll('button')].find((n) => /^close$/i.test((n.innerText || '').trim())); if (c) c.click() })
await wait(900)
const shareBtn = await p.evaluate(() => {
  const el = [...document.querySelectorAll('.s-top-actions button')].find((n) => /share/i.test(n.innerText))
  if (!el) return false
  el.click()
  return true
})
await wait(1800)
const share = await p.evaluate(() => {
  const sheet = document.querySelector('.s-sheet')
  if (!sheet) return { opened: false }
  const closes = [...sheet.querySelectorAll('button')].filter((n) => /^close$/i.test((n.innerText || '').trim()))
  const texts = [...sheet.querySelectorAll('button')].map((n) => (n.innerText || '').trim()).filter(Boolean)
  return { opened: true, closes: closes.length, buttons: texts.slice(0, 14) }
})
console.log('share sheet', JSON.stringify(share))
await p.screenshot({ path: '/tmp/final-share.png' })
await b.close()
