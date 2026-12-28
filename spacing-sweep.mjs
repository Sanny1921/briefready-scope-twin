import puppeteer from 'puppeteer-core'

const URL = 'https://briefready-scope-twin-1ccv.vercel.app/'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const log = (what, extra) => console.log(`${new Date().toISOString().slice(11, 23)} ${what}${extra !== undefined ? ' ' + JSON.stringify(extra) : ''}`)

// Flag sibling elements that sit side by side with no whitespace between them
// and no rendered gap: that is text the reader sees joined ("h2 links lost").
const AUDIT = () => {
  const out = []
  const seen = new Set()
  const visible = (el) => {
    const r = el.getBoundingClientRect()
    const s = getComputedStyle(el)
    return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && s.opacity !== '0'
  }
  const walk = (root) => {
    for (const el of root.querySelectorAll('*')) {
      if (!visible(el)) continue
      const kids = [...el.childNodes].filter((n) => n.nodeType === 1 || (n.nodeType === 3 && n.nodeValue.trim()))
      for (let i = 0; i < kids.length - 1; i++) {
        const a = kids[i]
        const b = kids[i + 1]
        if (a.nodeType !== 1 || b.nodeType !== 1) continue
        if (!a.innerText || !b.innerText) continue
        if (!visible(a) || !visible(b)) continue
        const ar = a.getBoundingClientRect()
        const br = b.getBoundingClientRect()
        const sameLine = Math.abs(ar.top - br.top) < 6 && ar.height > 4 && br.height > 4
        const gap = br.left - ar.right
        if (sameLine && gap > -1 && gap < 2) {
          const key = `${a.className}|${b.className}|${a.innerText.slice(0, 12)}${b.innerText.slice(0, 12)}`
          if (seen.has(key)) continue
          seen.add(key)
          out.push({
            joined: `${a.innerText.trim().slice(-22)} ❌ ${b.innerText.trim().slice(0, 22)}`,
            gap: Math.round(gap * 10) / 10,
            a: `${a.tagName}.${(a.className || '').toString().split(' ').slice(0, 2).join('.')}`,
            b: `${b.tagName}.${(b.className || '').toString().split(' ').slice(0, 2).join('.')}`,
            parent: `${el.tagName}.${(el.className || '').toString().split(' ').slice(0, 2).join('.')}`,
          })
        }
      }
    }
  }
  walk(document.body)
  return out
}

async function boot(width, height) {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: { width, height } })
  const p = await b.newPage()
  await p.setCacheEnabled(false)
  await p.goto(URL, { waitUntil: 'domcontentloaded' })
  await wait(2000)
  await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /skip|explore on my own/i.test(n.innerText)); if (el) el.click() })
  await wait(500)
  await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /use example brief/i.test(n.innerText)); if (el) el.click() })
  await wait(400)
  await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /analyse brief/i.test(n.innerText)); if (el) el.click() })
  await p.waitForSelector('.react-flow__node', { timeout: 45000 }).catch(() => {})
  await wait(2200)
  return { b, p }
}

async function report(p, label) {
  const found = await p.evaluate(AUDIT)
  log(`${label} flags`, { count: found.length })
  found.forEach((f) => log('    ', f))
  return found
}

const all = []

for (const w of [1280, 390]) {
  const { b, p } = await boot(w, w === 390 ? 780 : 800)
  const h = w === 390 ? 780 : 800

  // graph + inspector overview
  await report(p, `W=${w} graph`)

  // select a requirement, open advisor
  const target = await p.evaluate(() => {
    const els = [...document.querySelectorAll('.react-flow__node')]
    const el = els.find((n) => /payment/i.test(n.innerText)) || els[0]
    if (!el) return null
    el.scrollIntoView({ block: 'center' })
    return el.getAttribute('data-id')
  })
  await wait(600)
  const probe = await p.evaluate((id) => {
    const el = document.querySelector(`.react-flow__node[data-id="${id}"]`)
    if (!el) return null
    const r = el.getBoundingClientRect()
    return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), hit: document.elementFromPoint(Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2))?.closest('.react-flow__node')?.getAttribute('data-id') }
  }, target)
  if (probe && probe.hit === target) {
    await p.mouse.move(probe.x, probe.y); await wait(120)
    await p.mouse.down(); await wait(80); await p.mouse.up()
    await wait(1400)
  }
  await report(p, `W=${w} requirement selected`)
  await p.evaluate(() => document.querySelector('.adv-toggle')?.click())
  await wait(3500)
  await report(p, `W=${w} advisor open`)

  // impact report
  const opened = await p.evaluate(() => {
    const tryOne = [...document.querySelectorAll('button')].find((n) => /try one/i.test(n.innerText))
    if (tryOne) { tryOne.click(); return 'try one' }
    return null
  })
  await wait(1200)
  const simulated = await p.evaluate(() => {
    const el = [...document.querySelectorAll('button')].find((n) => /simulate impact/i.test(n.innerText))
    if (el) { el.click(); return true }
    return false
  })
  await wait(4000)
  log(`W=${w} impact`, { opened, simulated })
  await report(p, `W=${w} impact report`)
  await p.screenshot({ path: `/tmp/space-${w}-impact.png` })

  await b.close()
}
