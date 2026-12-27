import puppeteer from 'puppeteer-core'
import fs from 'node:fs'

const URL = 'https://briefready-scope-twin-1ccv.vercel.app/'
const IDLE_MS = 0
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const profile = '/tmp/br-profile-' + Date.now()

const b = await puppeteer.launch({
  headless: true,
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

const out = {}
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
  out.addonsGone = await p.evaluate(() => ![...document.querySelectorAll('button')].some((n) => /^Add-ons$/.test(n.innerText.trim())))
  out.scenarioButtons = await p.evaluate(() => [...document.querySelectorAll('button')].map((n) => n.innerText.trim()).filter((t) => /scenario/i.test(t)))
  await clickText(/^Save to Scenarios$/, 'save to scenarios')
  await wait(1500)
  out.toast1 = await p.evaluate(() => (document.querySelector('.s-toast') || {}).innerText || null)
  await wait(9000)
  out.toast2 = await p.evaluate(() => (document.querySelector('.s-toast') || {}).innerText || null)
  out.after = await p.evaluate(() => ({
    buttons: [...document.querySelectorAll('button')].map((n) => n.innerText.trim()).filter((t) => /scenario/i.test(t)),
    notice: (document.querySelector('.s-toast') || {}).innerText || null,
  }))
  await clickText(/^Discard simulation$/, 'discard')
  await wait(1500)
  await clickText(/^Scenarios$/, 'open scenarios')
  await wait(12000)
  out.afterDiscard = await p.evaluate(() => ({
    rows: [...document.querySelectorAll('.proj-item')].map((n) => n.innerText.replace(/\s+/g, ' ').slice(0, 80)),
    labels: [...document.querySelectorAll('.s-sec-label')].map((n) => n.innerText),
  }))
  await p.screenshot({ path: '/tmp/save-live.png' })
} catch (error) {
  stamp('RUN ERROR', { message: String(error.message).slice(0, 200) })
}
console.log('OUT ' + JSON.stringify(out))
try { await b.close() } catch {}
