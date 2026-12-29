import puppeteer from 'puppeteer-core'
const URL = 'https://briefready-scope-twin-1ccv.vercel.app/'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: { width: 320, height: 720 } })
const p = await b.newPage()
await p.setCacheEnabled(false)
await p.goto(URL, { waitUntil: 'domcontentloaded' })
await wait(2200)
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /explore on my own|skip/i.test(n.innerText)); if (el) el.click() })
await wait(500)
const list = await p.evaluate(() => [...document.querySelectorAll('header button, .s-nav button, .s-top button, button')].map((n) => ({
  t: (n.innerText || '').slice(0, 22), a: n.getAttribute('aria-label'), cls: n.className, vis: n.offsetParent !== null,
})).filter((x) => x.vis).slice(0, 14))
console.log(JSON.stringify(list, null, 0))
await b.close()
