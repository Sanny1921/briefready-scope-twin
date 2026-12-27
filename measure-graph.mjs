import puppeteer from 'puppeteer-core'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const b = await puppeteer.launch({ headless: false, executablePath: '/usr/bin/google-chrome', userDataDir: '/tmp/br-m-' + Date.now(), defaultViewport: { width: 1440, height: 900 }, args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--window-size=1441,901'] })
const p = await b.newPage()
await p.goto('https://briefready-scope-twin-1ccv.vercel.app/', { waitUntil: 'domcontentloaded' })
await p.waitForSelector('textarea')
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /use example brief/i.test(n.innerText)); if (el) el.click() })
await wait(500)
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /analyse brief/i.test(n.innerText)); if (el) el.click() })
await p.waitForFunction(() => document.querySelectorAll('.s-req').length > 0, { timeout: 60000 })
await wait(3000)
const m = await p.evaluate(() => {
  const all = [...document.querySelectorAll('*')]
  const big = all.map((el) => {
    const r = el.getBoundingClientRect()
    const cs = getComputedStyle(el)
    return { tag: el.tagName.toLowerCase(), cls: (el.className || '').toString().slice(0, 60), w: Math.round(r.width), h: Math.round(r.height), filter: cs.filter, backdrop: cs.backdropFilter, shadow: cs.boxShadow !== 'none' ? cs.boxShadow.slice(0, 40) : null }
  }).filter((x) => x.w * x.h > 2000000).sort((a, b) => b.w * b.h - a.w * a.h).slice(0, 8)
  const rf = document.querySelector('.react-flow__viewport, .react-flow')
  return {
    nodes: all.length,
    big,
    rf: rf ? { w: Math.round(rf.getBoundingClientRect().width), h: Math.round(rf.getBoundingClientRect().height), transform: getComputedStyle(rf).transform } : null,
    rfNodes: document.querySelectorAll('.react-flow__node').length,
    edges: document.querySelectorAll('.react-flow__edge').length,
  }
})
console.log(JSON.stringify(m, null, 1))
await b.close()
