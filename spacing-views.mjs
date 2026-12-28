import puppeteer from 'puppeteer-core'

const URL = 'https://briefready-scope-twin-1ccv.vercel.app/'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const log = (what, extra) => console.log(`${new Date().toISOString().slice(11, 23)} ${what}${extra !== undefined ? ' ' + JSON.stringify(extra) : ''}`)

const AUDIT = () => {
  const out = []
  const seen = new Set()
  const visible = (el) => {
    const r = el.getBoundingClientRect()
    const s = getComputedStyle(el)
    return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && s.opacity !== '0'
  }
  for (const el of document.querySelectorAll('*')) {
    if (!visible(el)) continue
    if (el.closest('ol')) continue // the stepper is a row of cards, not running text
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
          joined: `${a.innerText.trim().slice(-24)} ❌ ${b.innerText.trim().slice(0, 24)}`,
          a: `${a.tagName}.${(a.className || '').toString().split(' ').slice(0, 2).join('.')}`,
          b: `${b.tagName}.${(b.className || '').toString().split(' ').slice(0, 2).join('.')}`,
          parent: `${el.tagName}.${(el.className || '').toString().split(' ').slice(0, 2).join('.')}`,
        })
      }
    }
  }
  return out
}

async function report(p, label) {
  const found = await p.evaluate(AUDIT)
  log(`${label} flags`, { count: found.length })
  found.forEach((f) => log('    ', f))
}

const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: { width: 1280, height: 900 } })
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

async function menu(label) {
  const opened = await p.evaluate(() => {
    const el = document.querySelector('[aria-label="More actions"]') || [...document.querySelectorAll('button')].find((n) => /more actions|⋯|…/i.test(n.innerText || n.getAttribute('aria-label') || ''))
    if (el) { el.click(); return true }
    return false
  })
  await wait(700)
  const hit = await p.evaluate((label) => {
    const el = [...document.querySelectorAll('button, a, [role="menuitem"]')].find((n) => new RegExp(label, 'i').test(n.innerText || ''))
    if (el) { el.click(); return el.innerText.trim() }
    return null
  }, label)
  await wait(3000)
  log(`open ${label}`, { opened, hit })
  return hit
}

await report(p, '1280 graph')
await menu('scenarios')
await report(p, '1280 scenarios')
await p.screenshot({ path: '/tmp/space-scenarios.png' })

await menu('reviewers')
await report(p, '1280 reviewers')
await p.screenshot({ path: '/tmp/space-reviewers.png' })

await menu('export')
await report(p, '1280 export')
await p.screenshot({ path: '/tmp/space-export.png' })

await b.close()
