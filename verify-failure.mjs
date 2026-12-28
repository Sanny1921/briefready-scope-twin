import puppeteer from 'puppeteer-core'

const URL = 'https://briefready-scope-twin-1ccv.vercel.app/'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const log = (what, extra) => console.log(`${new Date().toISOString().slice(11, 23)} ${what}${extra !== undefined ? ' ' + JSON.stringify(extra) : ''}`)

async function boot(width, height, { failFirst = 0, throttle = false } = {}) {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: { width, height } })
  const p = await b.newPage()
  await p.setCacheEnabled(false)
  let remaining = failFirst
  let advisorCalls = 0
  await p.setRequestInterception(true)
  p.on('request', (r) => {
    if (/\/api\/advisor/.test(r.url())) {
      advisorCalls += 1
      if (remaining > 0) { remaining -= 1; log('  abort advisor', { call: advisorCalls }); r.abort('failed'); return }
    }
    r.continue()
  })
  if (throttle) {
    const cdp = await p.target().createCDPSession()
    await cdp.send('Network.enable')
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 900, downloadThroughput: 60 * 1024, uploadThroughput: 30 * 1024 })
  }
  await p.goto(URL, { waitUntil: 'domcontentloaded' })
  await wait(2200)
  await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /skip|explore on my own/i.test(n.innerText)); if (el) el.click() })
  await wait(600)
  await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /use example brief/i.test(n.innerText)); if (el) el.click() })
  await wait(500)
  await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /analyse brief/i.test(n.innerText)); if (el) el.click() })
  await p.waitForSelector('.react-flow__node', { timeout: 60000 }).catch(() => {})
  await wait(3000)
  return { b, p, calls: () => advisorCalls }
}

async function openAdvisor(p) {
  const node = await p.evaluate(() => {
    for (const el of document.querySelectorAll('.react-flow__node')) {
      const r = el.getBoundingClientRect()
      const x = Math.round(r.left + r.width / 2)
      const y = Math.round(r.top + r.height / 2)
      if (x > 4 && x < window.innerWidth - 4 && y > 60 && y < window.innerHeight - 4 && document.elementFromPoint(x, y)?.closest('.react-flow__node') === el) return { x, y, id: el.getAttribute('data-id') }
    }
    return null
  })
  if (!node) return null
  await p.mouse.move(node.x, node.y); await wait(120)
  await p.mouse.down(); await wait(90); await p.mouse.up()
  await wait(1800)
  const box = await p.evaluate(() => {
    const el = document.querySelector('.adv-toggle')
    if (!el) return null
    el.scrollIntoView({ block: 'center' })
    const r = el.getBoundingClientRect()
    return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }
  })
  if (!box) return null
  await wait(400)
  await p.mouse.move(box.x, box.y); await wait(100)
  await p.mouse.down(); await wait(80); await p.mouse.up()
  return node.id
}

async function state(p) {
  return p.evaluate(() => {
    const adv = document.querySelector('.adv')
    const text = adv ? adv.innerText.replace(/\s+/g, ' ') : ''
    return {
      options: document.querySelectorAll('.adv-option').length,
      loading: /Working through the options/.test(text),
      error: /could not be fetched|did not arrive in time/.test(text),
      retry: !!([...document.querySelectorAll('button')].find((n) => /^try again$/i.test(n.innerText.trim()))),
      snippet: text.slice(0, 200),
    }
  })
}

// Path A: the request is dropped twice, then the retry button is pressed and succeeds.
{
  const { b, p, calls } = await boot(390, 780, { failFirst: 2 })
  const id = await openAdvisor(p)
  let s = null
  for (let i = 0; i < 40; i++) {
    await wait(500)
    s = await state(p)
    if (s.error || s.options) break
  }
  log('A: after two dropped calls', { node: id, calls: calls(), ...s })
  await p.screenshot({ path: '/tmp/adv-error-390.png' })
  if (s && s.retry) {
    const btn = await p.evaluate(() => {
      const el = [...document.querySelectorAll('button')].find((n) => /^try again$/i.test(n.innerText.trim()))
      el.scrollIntoView({ block: 'center' })
      const r = el.getBoundingClientRect()
      return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }
    })
    await wait(300)
    await p.mouse.move(btn.x, btn.y); await wait(100)
    await p.mouse.down(); await wait(80); await p.mouse.up()
    let after = null
    for (let i = 0; i < 40; i++) {
      await wait(500)
      after = await state(p)
      if (after.options || after.error) break
    }
    log('A: after pressing Try again', { calls: calls(), ...after })
    await p.screenshot({ path: '/tmp/adv-retry-390.png' })
  }
  await b.close()
}

// Path B: slow network, no failures: it should still fill inside the deadline.
{
  const { b, p } = await boot(390, 780, { throttle: true })
  const id = await openAdvisor(p)
  const t = Date.now()
  let s = null
  for (let i = 0; i < 40; i++) {
    await wait(500)
    s = await state(p)
    if (s.options || s.error) break
  }
  log('B: slow network', { node: id, ms: Date.now() - t, ...s })
  await p.screenshot({ path: '/tmp/adv-slow-390.png' })
  await b.close()
}
