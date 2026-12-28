import puppeteer from 'puppeteer-core'
const URL = 'https://briefready-scope-twin-1ccv.vercel.app/'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const log = (w, e) => console.log(`${w}${e !== undefined ? ' ' + JSON.stringify(e) : ''}`)
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: { width: 1280, height: 900 } })
const p = await b.newPage()
await p.setCacheEnabled(false)
p.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') log('  console', m.text().slice(0, 200)) })
p.on('pageerror', (e) => log('  pageerror', String(e).slice(0, 200)))
await p.goto(URL, { waitUntil: 'domcontentloaded' })
await wait(2000)
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /start guided tour/i.test(n.innerText)); if (el) el.click() })
await wait(2500)
log('tour state', await p.evaluate(() => {
  const input = document.querySelector('[data-tour="brief-input"]')
  const example = document.querySelector('[data-tour="example-brief"]')
  return {
    briefLength: input ? input.value.length : null,
    exampleDisabled: example ? example.disabled : null,
    exampleVisible: example ? example.getBoundingClientRect().width : null,
    tipText: (document.querySelector('.guide-tip, [class*="guide-tip"]') || {}).innerText?.slice(0, 200) || null,
  }
}))
// press the example button ourselves and see if the app reacts at all
await p.evaluate(() => document.querySelector('[data-tour="example-brief"]')?.click())
await wait(800)
log('after manual example click', await p.evaluate(() => ({ briefLength: document.querySelector('[data-tour="brief-input"]')?.value.length, count: (document.querySelector('.count') || {}).innerText })))
await b.close()
