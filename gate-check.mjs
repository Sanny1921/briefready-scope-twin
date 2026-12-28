import puppeteer from 'puppeteer-core'
const URL = 'https://briefready-scope-twin-1ccv.vercel.app/'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: { width: 1280, height: 900 } })
const p = await b.newPage()
await p.setCacheEnabled(false)
await p.goto(URL, { waitUntil: 'domcontentloaded' })
await wait(2000)
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /start guided tour/i.test(n.innerText)); if (el) el.click() })
await wait(2000)
// fill the brief and analyse so the change field exists
await p.evaluate(() => document.querySelector('[data-tour="example-brief"]')?.click())
await wait(1200)
await p.evaluate(() => document.querySelector('[data-tour="analyse"]')?.click())
await wait(7000)
console.log(JSON.stringify(await p.evaluate(() => {
  const input = document.querySelector('[data-tour="change-input"]')
  return {
    exists: !!input,
    value: input ? input.value.slice(0, 40) : null,
    hasAttr: input ? input.getAttribute('data-has-text') : null,
    match: document.querySelectorAll('[data-tour="change-input"][data-has-text="true"]').length,
    outer: input ? input.outerHTML.slice(0, 200) : null,
  }
})))
await b.close()
