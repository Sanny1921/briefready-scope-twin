import puppeteer from 'puppeteer-core'
import fs from 'node:fs'

const URL = process.env.TARGET || 'https://briefready-scope-twin-1ccv.vercel.app/'
const IDLE_MS = Number(process.env.IDLE_MS || 60000)
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const profile = '/tmp/br-profile-' + Date.now()

const b = await puppeteer.launch({
  headless: process.env.HEADFUL === '1' ? false : true,
  executablePath: '/usr/bin/google-chrome',
  userDataDir: profile,
  defaultViewport: { width: 1440, height: 900 },
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--window-size=1441,901'],
})

const log = []
const stamp = (what, extra) => {
  const line = `${new Date().toISOString().slice(11, 23)} ${what}${extra ? ' ' + JSON.stringify(extra) : ''}`
  log.push(line)
  console.log(line)
}

b.on('disconnected', () => stamp('BROWSER DISCONNECTED'))
const p = await b.newPage()
p.on('error', (e) => stamp('PAGE ERROR', { message: String(e.message).slice(0, 200) }))
p.on('pageerror', (e) => stamp('PAGEERROR', { message: String(e.message).slice(0, 200) }))
p.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') stamp('CONSOLE ' + m.type(), { text: m.text().slice(0, 160) }) })
p.on('requestfailed', (r) => stamp('REQFAILED', { url: r.url().slice(0, 120), err: r.failure() && r.failure().errorText }))
p.on('response', (r) => { if (r.status() >= 400) stamp('HTTP ' + r.status(), { url: r.url().slice(0, 120) }) })

const client = await p.target().createCDPSession()
await client.send('Performance.enable')

// Optional: drive the page the way a screen recorder does, through CDP screencast.
if (process.env.SCREENCAST === '1') {
  const cast = await p.target().createCDPSession()
  cast.on('Page.screencastFrame', async (frame) => {
    try { await cast.send('Page.screencastFrameAck', { sessionId: frame.sessionId }) } catch { /* gone */ }
  })
  await cast.send('Page.enable')
  await cast.send('Page.startScreencast', { format: 'jpeg', quality: 70, everyNthFrame: 1 })
  stamp('screencast started')
}

let dead = false
const samples = []
async function sample(tag) {
  if (dead) return
  try {
    const { metrics } = await client.send('Performance.getMetrics')
    const get = (n) => (metrics.find((m) => m.name === n) || {}).value
    const row = {
      t: tag,
      heapMB: +(get('JSHeapUsedSize') / 1048576).toFixed(1),
      nodes: get('Nodes'),
      listeners: get('JSEventListeners'),
      layouts: get('LayoutCount'),
      styles: get('RecalcStyleCount'),
      heapLimitMB: +(get('JSHeapTotalSize') / 1048576).toFixed(1),
    }
    samples.push(row)
    console.log('SAMPLE ' + JSON.stringify(row))
  } catch (e) {
    dead = true
    console.log('SAMPLE FAILED (renderer gone): ' + String(e.message).slice(0, 120))
  }
}

async function clickText(re, tag) {
  const ok = await p.evaluate((pattern) => {
    const rx = new RegExp(pattern, 'i')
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
  await p.waitForSelector('textarea', { timeout: 20000 })
  stamp('textarea ready')
  await clickText(/use example brief/i, 'example')
  await wait(600)
  await clickText(/analyse brief/i, 'analyse')
  await p.waitForFunction(() => document.querySelectorAll('.s-req').length > 0, { timeout: 60000 })
  let count = await p.evaluate(() => document.querySelectorAll('.s-req').length)
  for (let attempt = 0; attempt < 3 && count < 13; attempt++) {
    stamp('retry analyse for a bigger set', { count })
    await clickText(/analyse brief/i, 'analyse again')
    await wait(9000)
    count = await p.evaluate(() => document.querySelectorAll('.s-req').length)
  }
  stamp('requirements', { count })
  await wait(1500)

  const typed = await p.evaluate(() => {
    const el = document.querySelector('[data-tour="change-input"]') || document.querySelector('.s-bar input, .s-bar textarea')
    if (!el) return false
    const setter = Object.getOwnPropertyDescriptor(el.constructor.prototype, 'value').set
    setter.call(el, 'Let customers pay with UPI at checkout')
    el.dispatchEvent(new Event('input', { bubbles: true }))
    return true
  })
  stamp('typed change', { typed })
  await clickText(/simulate impact/i, 'simulate')
  await p.waitForFunction(() => /baseline unchanged/i.test(document.body.innerText), { timeout: 60000 })
  stamp('simulation done')

  if (process.env.NOBLUR === '1') {
    await p.addStyleTag({ content: '*{backdrop-filter:none !important;-webkit-backdrop-filter:none !important;box-shadow:none !important;filter:none !important;animation:none !important}' })
    stamp('heavy-css disabled')
  }
  await clickText(/^scenarios$/i, 'scenarios')
  await p.waitForSelector('#scenario-name', { timeout: 15000 })
  stamp('sheet open')
  await sample('sheet-open')

  await p.type('#scenario-name', 'With UPI payments')
  await clickText(/save scenario/i, 'save')
  await p.waitForFunction(() => /SAVED SCENARIOS\s*·\s*1/i.test(document.body.innerText), { timeout: 45000 })
  stamp('scenario saved')

  // (a) idle with the sheet open, sampling every second
  const start = Date.now()
  let tick = 0
  while (Date.now() - start < IDLE_MS) {
    await wait(1000)
    await sample('idle+' + ++tick + 's')
    if (dead) break
  }
  if (!dead) {
    stamp('idle survived', { seconds: IDLE_MS / 1000 })
    const box = await p.evaluate(() => {
      const el = document.querySelector('.proj-item input[type="checkbox"]')
      if (!el) return null
      const r = el.getBoundingClientRect()
      return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), rows: document.querySelectorAll('.proj-item').length }
    })
    stamp('checkbox', box)
    if (box) {
      // A real press at the box, and if that does not register, the element's own click.
      await p.mouse.move(box.x, box.y)
      await p.mouse.down(); await wait(60); await p.mouse.up()
      await wait(400)
      let checked = await p.evaluate(() => document.querySelectorAll('.proj-item input[type="checkbox"]:checked').length)
      if (!checked) {
        await p.evaluate(() => { const el = document.querySelector('.proj-item input[type="checkbox"]'); if (el) el.click() })
        await wait(400)
        checked = await p.evaluate(() => document.querySelectorAll('.proj-item input[type="checkbox"]:checked').length)
        stamp('tick via element click', { checked })
      } else {
        stamp('tick via mouse', { checked })
      }
      for (let i = 1; i <= 25 && !dead; i++) { await wait(1000); await sample('after-tick+' + i + 's') }
      stamp('tick survived', { checked: await p.evaluate(() => document.querySelectorAll('.proj-item input[type="checkbox"]:checked').length) })
    }
  }
} catch (error) {
  stamp('RUN ERROR', { message: String(error.message).slice(0, 200) })
}

fs.writeFileSync('/tmp/scenarios-repro.json', JSON.stringify({ samples, log }, null, 1))
try { await b.close() } catch { /* already gone */ }
