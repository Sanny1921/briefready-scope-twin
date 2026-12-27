import puppeteer from 'puppeteer-core'

const URL = 'https://briefready-scope-twin-1ccv.vercel.app/'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const stamp = (what, extra) => console.log(`${new Date().toISOString().slice(11, 23)} ${what}${extra ? ' ' + JSON.stringify(extra) : ''}`)

const b = await puppeteer.launch({
  headless: false,
  executablePath: '/usr/bin/google-chrome',
  userDataDir: '/tmp/br-save-' + Date.now(),
  defaultViewport: { width: 1440, height: 900 },
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--window-size=1441,901'],
})
b.on('disconnected', () => stamp('BROWSER DISCONNECTED'))
const p = await b.newPage()
p.on('pageerror', (e) => stamp('PAGEERROR', { m: String(e.message).slice(0, 160) }))
p.on('console', (m) => { if (m.type() === 'error') stamp('CONSOLE', { t: m.text().slice(0, 160) }) })
p.on('request', (r) => { if (/scenarios/.test(r.url())) stamp('REQ', { url: r.url().slice(-30), method: r.method() }) })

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
  await p.waitForSelector('textarea', { timeout: 20000 })
  await click(/use example brief/i, 'example')
  await wait(500)
  await click(/analyse brief/i, 'analyse')
  await p.waitForFunction(() => document.querySelectorAll('.s-req').length > 0, { timeout: 60000 })
  await wait(1500)
  await p.evaluate(() => {
    const el = document.querySelector('[data-tour="change-input"]')
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
    setter.call(el, 'Let customers pay with UPI at checkout')
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await wait(500)
  await click(/simulate impact/i, 'simulate')
  await p.waitForFunction(() => /baseline unchanged/i.test(document.body.innerText), { timeout: 45000 })
  stamp('simulated')

  const box = await p.evaluate(() => {
    const el = [...document.querySelectorAll('button')].find((n) => /^Save to Scenarios$/.test(n.innerText.trim()))
    if (!el) return { found: false }
    const r = el.getBoundingClientRect()
    const cx = Math.round(r.left + r.width / 2)
    const cy = Math.round(r.top + r.height / 2)
    const top = document.elementFromPoint(cx, cy)
    return {
      found: true, x: cx, y: cy, w: Math.round(r.width), h: Math.round(r.height),
      disabled: el.disabled,
      onTop: top ? top.tagName + '.' + (top.className || '').toString().slice(0, 50) : null,
      topText: top ? (top.innerText || '').slice(0, 40) : null,
    }
  })
  stamp('button', box)

  // Is the panel scrollable, and does scrolling bring the control into view?
  const scrollInfo = await p.evaluate(() => {
    const el = [...document.querySelectorAll('button')].find((n) => /^Save to Scenarios$/.test(n.innerText.trim()))
    let node = el && el.parentElement
    const chain = []
    while (node) {
      const cs = getComputedStyle(node)
      if (node.scrollHeight > node.clientHeight + 2 && /auto|scroll/.test(cs.overflowY)) {
        chain.push({ cls: (node.className || '').toString().slice(0, 40), sh: node.scrollHeight, ch: node.clientHeight })
      }
      node = node.parentElement
    }
    return chain
  })
  stamp('scroll containers', scrollInfo)
  const scrolled = await p.evaluate(() => {
    const el = [...document.querySelectorAll('button')].find((n) => /^Save to Scenarios$/.test(n.innerText.trim()))
    if (!el) return null
    el.scrollIntoView({ block: 'center' })
    const r = el.getBoundingClientRect()
    return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }
  })
  const hit = await p.evaluate((pt) => {
    const el = document.elementFromPoint(pt.x, pt.y)
    const bd = document.querySelector('.guide-backdrop')
    const cs = bd ? getComputedStyle(bd) : null
    return {
      tag: el ? el.tagName : null,
      cls: el ? (el.className || '').toString().slice(0, 60) : null,
      backdrop: bd ? { pe: cs.pointerEvents, op: cs.opacity, z: cs.zIndex, disp: cs.display, vis: cs.visibility, text: (bd.innerText || '').replace(/\s+/g, ' ').slice(0, 50) } : null,
    }
  }, scrolled || { x: 0, y: 0 })
  stamp('element at point after scroll', hit)
  stamp('after scrollIntoView', scrolled)
  if (scrolled) { box.x = scrolled.x; box.y = scrolled.y }

  if (box.found) {
    await p.mouse.move(box.x, box.y)
    await wait(150)
    await p.mouse.down(); await wait(80); await p.mouse.up()
    await wait(2000)
    stamp('after real click', await p.evaluate(() => ({
      label: ([...document.querySelectorAll('button')].find((n) => /scenario/i.test(n.innerText) && !/^Scenarios$/.test(n.innerText.trim())) || {}).innerText || null,
      toast: (document.querySelector('.s-toast') || {}).innerText || null,
    })))
    await wait(9000)
    stamp('after wait', await p.evaluate(() => ({
      toast: (document.querySelector('.s-toast') || {}).innerText || null,
      labels: [...document.querySelectorAll('button')].map((n) => n.innerText.trim()).filter((t) => /scenario|saved/i.test(t)),
    })))
  }
  await p.screenshot({ path: '/tmp/save-real-click.png' })
} catch (error) {
  stamp('RUN ERROR', { m: String(error.message).slice(0, 180) })
}
try { await b.close() } catch { /* gone */ }
