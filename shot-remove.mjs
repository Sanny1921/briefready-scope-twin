import puppeteer from 'puppeteer-core'

const URL = 'https://briefready-scope-twin-1ccv.vercel.app/'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const log = (what, extra) => console.log(`${new Date().toISOString().slice(11, 23)} ${what}${extra !== undefined ? ' ' + JSON.stringify(extra) : ''}`)

async function shot(width, height, file) {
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
  await wait(3500)

  const node = await p.evaluate(() => {
    for (const el of document.querySelectorAll('.react-flow__node')) {
      const r = el.getBoundingClientRect()
      const x = Math.round(r.left + r.width / 2)
      const y = Math.round(r.top + r.height / 2)
      if (x > 4 && x < window.innerWidth - 4 && y > 60 && y < window.innerHeight - 4 && document.elementFromPoint(x, y)?.closest('.react-flow__node') === el) {
        return { id: el.getAttribute('data-id'), x, y }
      }
    }
    return null
  })
  if (!node) { log('no node', { width }); await b.close(); return }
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
  if (box) {
    await wait(400)
    await p.mouse.move(box.x, box.y); await wait(100)
    await p.mouse.down(); await wait(80); await p.mouse.up()
    await wait(2500)
  }
  const info = await p.evaluate(() => {
    const rm = document.querySelector('.adv-remove')
    if (!rm) return null
    rm.scrollIntoView({ block: 'center' })
    return { text: rm.innerText.replace(/\n/g, ' / ') }
  })
  await wait(600)
  log(`W=${width} remove block`, info)
  await p.screenshot({ path: file })
  await b.close()
}

await shot(1280, 800, '/tmp/remove-1280.png')
await shot(390, 780, '/tmp/remove-390.png')
