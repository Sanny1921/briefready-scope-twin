import puppeteer from 'puppeteer-core'

const URL = 'https://briefready-scope-twin-1ccv.vercel.app/'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const stamp = (what, extra) => console.log(`${new Date().toISOString().slice(11, 23)} ${what}${extra ? ' ' + JSON.stringify(extra) : ''}`)

const b = await puppeteer.launch({
  headless: false,
  executablePath: '/usr/bin/google-chrome',
  userDataDir: '/tmp/br-warm-' + Date.now(),
  defaultViewport: { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--window-size=391,845'],
})
const p = await b.newPage()
const errors = []
p.on('pageerror', (e) => { const l = { m: String(e.message).slice(0, 220), stack: String(e.stack || '').split('\n').slice(0, 3).join(' | ') }; errors.push(l); stamp('PAGEERROR', l) })
p.on('console', (m) => { if (m.type() === 'error') { const l = { c: m.text().slice(0, 300) }; errors.push(l); stamp('CONSOLE', l) } })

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
const check = async (tag) => {
  const s = await p.evaluate(() => ({
    boundary: /Something in this screen broke/.test(document.body.innerText),
    tail: (document.body.innerText || '').replace(/\s+/g, ' ').slice(-90),
  }))
  stamp('state ' + tag, s)
  if (s.boundary) await p.screenshot({ path: '/tmp/mob-boundary.png' })
  return s
}

try {
  await p.goto(URL, { waitUntil: 'domcontentloaded', timeout: 45000 })
  await wait(2500)
  await click(/skip|explore on my own|start guided tour/i, 'welcome')
  await wait(1000)
  await click(/use example brief/i, 'example')
  await wait(600)
  await click(/analyse brief/i, 'analyse')
  await p.waitForFunction(() => document.querySelectorAll('.s-req').length > 0, { timeout: 60000 })
  await wait(4000)
  await check('analysed')
  const stored = await p.evaluate(() => Object.keys(localStorage))
  stamp('localStorage keys', stored)

  // warm start: reload, then open the saved project from the list
  await p.reload({ waitUntil: 'domcontentloaded' })
  await wait(3000)
  await click(/skip|explore on my own|start guided tour/i, 'welcome after reload')
  await wait(1000)
  await check('after reload')
  await click(/projects/i, 'projects')
  await wait(2000)
  await check('projects sheet')
  await p.screenshot({ path: '/tmp/mob-projects.png' })

  // open the first saved project
  const opened = await p.evaluate(() => {
    const el = document.querySelector('.proj-item button, .proj-item a, .proj-title')
    if (!el) return false
    el.click()
    return true
  })
  stamp('open project', { opened })
  await wait(4000)
  await check('project opened')
  await p.screenshot({ path: '/tmp/mob-opened.png' })

  // move between stages on the reopened project
  for (const label of ['Check the requirements', 'See what needs what', 'Add one requirement', 'Apply or discard']) {
    await p.evaluate((text) => {
      const el = [...document.querySelectorAll('button, a, li, div')].find((n) => (n.innerText || '').trim().startsWith(text))
      if (el) el.click()
    }, label)
    await wait(1500)
    await check('stage ' + label)
  }
} catch (error) {
  stamp('RUN ERROR', { m: String(error.message).slice(0, 180) })
}
console.log('ERRORS ' + JSON.stringify(errors.slice(0, 6)))
try { await b.close() } catch { /* gone */ }
