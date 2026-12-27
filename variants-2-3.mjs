import puppeteer from 'puppeteer-core'

const URL = 'https://briefready-scope-twin-1ccv.vercel.app/'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const stamp = (what, extra) => console.log(`${new Date().toISOString().slice(11, 23)} ${what}${extra ? ' ' + JSON.stringify(extra) : ''}`)

const b = await puppeteer.launch({
  headless: false,
  executablePath: '/usr/bin/google-chrome',
  userDataDir: '/tmp/br-v23-' + Date.now(),
  defaultViewport: { width: 1440, height: 900 },
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--window-size=1441,901'],
})
let dead = false
b.on('disconnected', () => { dead = true; stamp('BROWSER DISCONNECTED') })
const p = await b.newPage()
p.on('pageerror', (e) => stamp('PAGEERROR', { m: String(e.message).slice(0, 140) }))
p.on('console', (m) => { if (m.type() === 'error') stamp('CONSOLE', { t: m.text().slice(0, 140) }) })

const click = async (re, tag) => {
  const ok = await p.evaluate((src) => {
    const rx = new RegExp(src, 'i')
    const el = [...document.querySelectorAll('button, a')].find((n) => rx.test((n.innerText || '').trim()))
    if (!el) return false
    el.click()
    return true
  }, re.source || re)
  stamp('click ' + tag, { ok })
  return ok
}
const typeInto = async (selector, text) => {
  await p.evaluate((sel, value) => {
    const el = document.querySelector(sel)
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
    setter.call(el, value)
    el.dispatchEvent(new Event('input', { bubbles: true }))
  }, selector, text)
}

try {
  await p.goto(URL, { waitUntil: 'domcontentloaded', timeout: 45000 })
  await p.waitForSelector('textarea', { timeout: 20000 })
  await click(/use example brief/i, 'example')
  await wait(500)
  await click(/analyse brief/i, 'analyse')
  await p.waitForFunction(() => document.querySelectorAll('.s-req').length > 0, { timeout: 60000 })
  stamp('requirements', { n: await p.evaluate(() => document.querySelectorAll('.s-req').length) })
  await wait(1200)

  // Two simulations, both saved as scenarios, then compare: the path a person
  // takes when they want to keep options.
  for (const [text, name] of [['Let customers pay with UPI at checkout', 'With UPI'], ['Let customers save a cart for later', 'With saved cart']]) {
    await typeInto('[data-tour="change-input"]', text)
    await wait(400)
    await click(/simulate impact/i, 'simulate')
    await p.waitForFunction(() => /baseline unchanged/i.test(document.body.innerText), { timeout: 45000 })
    stamp('simulated', { text })
    await click(/^Save to Scenarios$/i, 'save')
    await wait(9000)
    stamp('saved', { name })
    await click(/^Discard simulation$/i, 'discard')
    await wait(1200)
  }

  await click(/^Scenarios$/i, 'scenarios')
  await p.waitForSelector('#scenario-name', { timeout: 15000 })
  await wait(3000)
  // tick both and compare
  await p.evaluate(() => { document.querySelectorAll('.proj-item input[type="checkbox"]').forEach((el) => el.click()) })
  await wait(800)
  await click(/Compare/i, 'compare')
  stamp('compare clicked')
  for (let i = 1; i <= 25 && !dead; i++) { await wait(1000); if (i % 5 === 0) stamp('compare alive', { s: i }) }
  const rows = await p.evaluate(() => document.querySelectorAll('.compare-table tbody tr').length)
  stamp('compare rows', { rows })

  // Variant 3: the tour running with the sheet open.
  await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /^Close$/.test(n.innerText.trim())); if (el) el.click() })
  await wait(800)
  await click(/^Guide$/i, 'guide')
  await wait(800)
  await p.evaluate(() => { const h = [...document.querySelectorAll('.guide-section-head')].find((x) => /four reviewers/i.test(x.innerText)); if (h) h.click() })
  await wait(500)
  await p.evaluate(() => { const l = [...document.querySelectorAll('.guide-inline-link')].find((x) => /show me in the app/i.test(x.innerText)); if (l) l.click() })
  await wait(4000)
  for (let i = 1; i <= 25 && !dead; i++) { await wait(1000); if (i % 5 === 0) stamp('tour+sheet alive', { s: i }) }
  stamp('tour sheet open', { sheet: await p.evaluate(() => !!document.querySelector('.s-sheet')) })
  await p.screenshot({ path: '/tmp/v23.png' })
} catch (error) {
  stamp('RUN ERROR', { m: String(error.message).slice(0, 180) })
}
try { await b.close() } catch { /* gone */ }
