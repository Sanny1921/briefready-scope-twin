import puppeteer from 'puppeteer-core'
const URL = 'https://briefready-scope-twin-1ccv.vercel.app/'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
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
await p.waitForSelector('.react-flow__node', { timeout: 60000 }).catch(() => {})
await wait(2500)
await p.evaluate(() => document.querySelector('[aria-label="More actions"]')?.click())
await wait(700)
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /four reviewers/i.test(n.innerText)); if (el) el.click() })
await wait(6000)
console.log(JSON.stringify(await p.evaluate(() => {
  const t = document.body.innerText.replace(/\s+/g, ' ')
  const rail = document.querySelector('.rv-rail')
  return {
    sheet: /Four reviewers|reviewers/i.test(t),
    personas: rail ? [...rail.querySelectorAll('button')].map((n) => n.innerText.replace(/\s+/g, ' ').slice(0, 24)) : null,
    findings: document.querySelectorAll('[class*="rv-finding"]').length,
    summary: /Summary|summary/i.test(t),
  }
})))
await p.screenshot({ path: '/tmp/personas-live.png' })
await b.close()
