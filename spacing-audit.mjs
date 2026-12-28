import puppeteer from 'puppeteer-core'

const URL = 'https://briefready-scope-twin-1ccv.vercel.app/'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const log = (what, extra) => console.log(`${new Date().toISOString().slice(11, 23)} ${what}${extra !== undefined ? ' ' + JSON.stringify(extra) : ''}`)

const AUDIT = () => {
  const out = []
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  const items = []
  while (walker.nextNode()) {
    const n = walker.currentNode
    const t = n.nodeValue
    if (!t || !t.trim()) continue
    const range = document.createRange()
    range.selectNodeContents(n)
    const rects = [...range.getClientRects()].filter((r) => r.width > 0 && r.height > 0)
    if (!rects.length) continue
    items.push({ node: n, text: t, rects })
  }
  for (let i = 0; i < items.length; i++) {
    const a = items[i]
    const aLast = a.rects[a.rects.length - 1]
    const aText = a.text.trimEnd()
    if (!aText) continue
    const aEnd = aText[aText.length - 1]
    if (!/[A-Za-z0-9%)\]]/.test(aEnd)) continue
    for (let j = 0; j < items.length; j++) {
      if (i === j) continue
      const b = items[j]
      const bFirst = b.rects[0]
      const bText = b.text.trimStart()
      if (!bText) continue
      const bStart = bText[0]
      if (!/[A-Za-z0-9(]/.test(bStart)) continue
      // same visual line, b starts right where a ends
      const sameLine = Math.abs(aLast.top - bFirst.top) < 6
      const gap = bFirst.left - aLast.right
      if (sameLine && gap >= -1.5 && gap < 2.0) {
        const host = a.node.parentElement?.closest('[class]')
        const host2 = b.node.parentElement?.closest('[class]')
        out.push({
          joined: `${aText.slice(-26)}|${bText.slice(0, 26)}`,
          gap: Math.round(gap * 10) / 10,
          a: `${a.node.parentElement?.tagName}.${(a.node.parentElement?.className || '').toString().split(' ')[0]}`,
          b: `${b.node.parentElement?.tagName}.${(b.node.parentElement?.className || '').toString().split(' ')[0]}`,
          host: (host?.className || '').toString().slice(0, 60),
          host2: (host2?.className || '').toString().slice(0, 60),
        })
      }
    }
  }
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

for (const w of [1280, 390]) {
  const { b, p } = await boot(w, w === 390 ? 780 : 800)
  const found = await p.evaluate(AUDIT)
  log(`W=${w} touching-text pairs`, { count: found.length })
  const seen = new Set()
  for (const f of found) {
    const key = f.joined
    if (seen.has(key)) continue
    seen.add(key)
    log('   ', f)
  }
  await b.close()
}
