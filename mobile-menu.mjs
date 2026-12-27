import puppeteer from 'puppeteer-core'

const URL = 'https://briefready-scope-twin-1ccv.vercel.app/'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const stamp = (what, extra) => console.log(`${new Date().toISOString().slice(11, 23)} ${what}${extra ? ' ' + JSON.stringify(extra) : ''}`)

const b = await puppeteer.launch({
  headless: false,
  executablePath: '/usr/bin/google-chrome',
  userDataDir: '/tmp/br-menu-' + Date.now(),
  defaultViewport: { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--window-size=391,845'],
})
const p = await b.newPage()
const errors = []
p.on('pageerror', (e) => { const l = { m: String(e.message).slice(0, 200) }; errors.push(l); stamp('PAGEERROR', l) })
p.on('console', (m) => { if (m.type() === 'error') { const l = { c: m.text().slice(0, 200) }; errors.push(l); stamp('CONSOLE', l) } })

const state = async (tag) => {
  const s = await p.evaluate(() => ({
    boundary: /Something in this screen broke/.test(document.body.innerText),
    menu: !!document.querySelector('.s-menu'),
    items: [...document.querySelectorAll('.s-menu-item')].map((n) => n.innerText.trim()),
  }))
  stamp('state ' + tag, s)
  return s
}

try {
  await p.goto(URL, { waitUntil: 'domcontentloaded', timeout: 45000 })
  await wait(2500)
  await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /skip|explore on my own|start guided tour/i.test(n.innerText)); if (el) el.click() })
  await wait(1200)
  await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /use example brief/i.test(n.innerText)); if (el) el.click() })
  await wait(600)
  await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /analyse brief/i.test(n.innerText)); if (el) el.click() })
  await p.waitForFunction(() => document.querySelectorAll('.s-req').length > 0, { timeout: 60000 })
  await wait(2500)

  // A real tap on the burger, as a thumb would land it.
  // Close the tour first: its tooltip sits above the header and would take the tap.
  await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /skip tour/i.test(n.innerText)); if (el) el.click() })
  await wait(1200)
  await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /^Close$/i.test(n.innerText.trim())); if (el) el.click() })
  await wait(600)
  const burger = await p.evaluate(() => {
    const el = document.querySelector('.s-burger')
    if (!el) return null
    const r = el.getBoundingClientRect()
    return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }
  })
  stamp('burger', burger)
  const onTop = await p.evaluate((pt) => {
    const el = document.elementFromPoint(pt.x, pt.y)
    return el ? { tag: el.tagName, cls: (el.className || '').toString().slice(0, 50) } : null
  }, burger || { x: 0, y: 0 })
  stamp('element at burger', onTop)
  if (burger) {
    await p.mouse.move(burger.x, burger.y)
    await p.mouse.down(); await wait(70); await p.mouse.up()
  }
  await wait(400)
  const afterReal = await state('after real tap')
  if (!afterReal.menu) {
    await p.evaluate(() => { const el = document.querySelector('.s-burger'); if (el) el.click() })
    await wait(600)
    await state('after element click')
  }
  await wait(1500)
  const opened = await state('after tap')
  await p.screenshot({ path: '/tmp/mob-menu-open.png' })

  // every item must work: tap the guide, then reopen and tap Scenarios
  const tap = async (re, tag) => {
    const ok = await p.evaluate((src) => {
      const rx = new RegExp(src, 'i')
      const el = [...document.querySelectorAll('.s-menu-item')].find((n) => rx.test(n.innerText))
      if (!el) return false
      el.click()
      return true
    }, re.source || re)
    stamp('menu item ' + tag, { ok })
    await wait(2500)
    return ok
  }
  await p.screenshot({ path: '/tmp/mob-menu-open.png' })
  const top = await p.evaluate(() => {
    const el = document.querySelector('.s-menu')
    return el ? { rect: (() => { const r = el.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)] })() } : null
  })
  stamp('menu box', top)
  await tap(/scenarios/i, 'scenarios')
  await state('scenarios opened')
  await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /^Close$/i.test(n.innerText.trim())); if (el) el.click() })
  await wait(800)
  await p.mouse.move(burger.x, burger.y); await p.mouse.down(); await wait(70); await p.mouse.up()
  await wait(1000)
  await tap(/four reviewers/i, 'reviewers')
  await state('reviewers opened')
  await p.screenshot({ path: '/tmp/mob-menu-reviewers.png' })
} catch (error) {
  stamp('RUN ERROR', { m: String(error.message).slice(0, 180) })
}
console.log('ERRORS ' + JSON.stringify(errors.slice(0, 5)))
try { await b.close() } catch { /* gone */ }
