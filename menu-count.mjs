import puppeteer from 'puppeteer-core'

const URL = 'https://briefready-scope-twin-1ccv.vercel.app/'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const stamp = (what, extra) => console.log(`${new Date().toISOString().slice(11, 23)} ${what}${extra ? ' ' + JSON.stringify(extra) : ''}`)

const b = await puppeteer.launch({
  headless: false,
  executablePath: '/usr/bin/google-chrome',
  userDataDir: '/tmp/br-count-' + Date.now(),
  defaultViewport: { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--window-size=391,845'],
})
const p = await b.newPage()
const errors = []
p.on('pageerror', (e) => errors.push(String(e.message).slice(0, 120)))

const openMenu = async (tag) => {
  await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /skip tour|explore on my own/i.test(n.innerText)); if (el) el.click() })
  await wait(600)
  await p.evaluate(() => { const el = document.querySelector('.s-burger'); if (el) el.click() })
  await wait(700)
  const items = await p.evaluate(() => [...document.querySelectorAll('.s-menu-item')].map((n) => n.innerText.trim()))
  stamp('menu ' + tag, { count: items.length, items })
  await p.evaluate(() => { const el = document.querySelector('.s-burger'); if (el) el.click() })
  await wait(400)
  return items
}

try {
  await p.goto(URL, { waitUntil: 'domcontentloaded', timeout: 45000 })
  await wait(2500)
  const fresh = await openMenu('fresh, nothing analysed')

  await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /use example brief/i.test(n.innerText)); if (el) el.click() })
  await wait(600)
  await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /analyse brief/i.test(n.innerText)); if (el) el.click() })
  await p.waitForFunction(() => document.querySelectorAll('.s-req').length > 0, { timeout: 60000 })
  await wait(2000)
  const after = await openMenu('after analysis')
  stamp('RESULT', { fresh: fresh.length, afterAnalysis: after.length })
} catch (error) {
  stamp('RUN ERROR', { m: String(error.message).slice(0, 160) })
}
stamp('errors', errors.slice(0, 3))
try { await b.close() } catch { /* gone */ }
