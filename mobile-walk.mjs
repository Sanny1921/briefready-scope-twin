import puppeteer from 'puppeteer-core'

const URL = 'https://briefready-scope-twin-1ccv.vercel.app/'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const stamp = (what, extra) => console.log(`${new Date().toISOString().slice(11, 23)} ${what}${extra ? ' ' + JSON.stringify(extra) : ''}`)

const b = await puppeteer.launch({
  headless: false,
  executablePath: '/usr/bin/google-chrome',
  userDataDir: '/tmp/br-mob-' + Date.now(),
  defaultViewport: { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--window-size=391,845'],
})
b.on('disconnected', () => stamp('BROWSER DISCONNECTED'))
const p = await b.newPage()
const errors = []
p.on('pageerror', (e) => { const line = { kind: 'pageerror', message: String(e.message).slice(0, 200), stack: String(e.stack || '').split('\n').slice(0, 4).join(' | ') }; errors.push(line); stamp('PAGEERROR', line) })
p.on('console', (m) => { if (m.type() === 'error') { const line = { kind: 'console', text: m.text().slice(0, 260) }; errors.push(line); stamp('CONSOLE', line) } })

const state = async (tag) => {
  const s = await p.evaluate(() => ({
    boundary: /Something in this screen broke/.test(document.body.innerText),
    head: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 90),
  }))
  stamp('state ' + tag, s)
  return s
}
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

try {
  await p.goto(URL, { waitUntil: 'domcontentloaded', timeout: 45000 })
  await wait(2500)
  await state('landing')
  // dismiss the welcome if it is up
  await click(/skip|explore on my own|start guided tour/i, 'welcome-dismiss')
  await wait(1200)
  await state('after welcome')

  await click(/use example brief/i, 'example')
  await wait(600)
  await click(/analyse brief/i, 'analyse')
  await p.waitForFunction(() => document.querySelectorAll('.s-req').length > 0, { timeout: 60000 })
  await wait(1500)
  await state('analysed')
  await p.screenshot({ path: '/tmp/mob-1-analysed.png' })

  // open a requirement (mobile: the list opens the panel)
  await p.evaluate(() => { const el = document.querySelector('.s-req'); if (el) el.click() })
  await wait(1800)
  await state('requirement open')
  await p.screenshot({ path: '/tmp/mob-2-requirement.png' })

  // simulate from the bar
  await p.evaluate(() => {
    const el = document.querySelector('[data-tour="change-input"]')
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
    setter.call(el, 'Let customers pay with UPI at checkout')
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await wait(500)
  await click(/simulate impact/i, 'simulate')
  await wait(6000)
  await state('simulated')
  await p.screenshot({ path: '/tmp/mob-3-simulated.png' })

  // the other mobile surfaces
  await click(/four reviewers/i, 'reviewers')
  await wait(7000)
  await state('reviewers')
  await p.screenshot({ path: '/tmp/mob-4-reviewers.png' })
  await click(/^close$/i, 'close reviewers')
  await wait(800)

  await click(/^scenarios$/i, 'scenarios')
  await wait(8000)
  await state('scenarios')
  await p.screenshot({ path: '/tmp/mob-5-scenarios.png' })
} catch (error) {
  stamp('RUN ERROR', { m: String(error.message).slice(0, 180) })
}
console.log('ERRORS ' + JSON.stringify(errors.slice(0, 6)))
try { await b.close() } catch { /* gone */ }
