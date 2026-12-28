import puppeteer from 'puppeteer-core'

const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const stamp = (what, extra) => console.log(`${new Date().toISOString().slice(11, 23)} ${what}${extra ? ' ' + JSON.stringify(extra) : ''}`)

const width = Number(process.env.W || 1280)
const b = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome',
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
  defaultViewport: { width, height: 800 },
})
const p = await b.newPage()
const errs = []
p.on('pageerror', (e) => errs.push(String(e.message).slice(0, 140)))
p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 140)) })

try {
  await p.goto('https://briefready-scope-twin-1ccv.vercel.app/', { waitUntil: 'domcontentloaded' })
  await wait(2200)
  await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /skip|explore on my own/i.test(n.innerText)); if (el) el.click() })
  await wait(700)
  await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /use example brief/i.test(n.innerText)); if (el) el.click() })
  await wait(600)
  await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /analyse brief/i.test(n.innerText)); if (el) el.click() })
  for (let i = 0; i < 30; i++) { await wait(1500); if (await p.evaluate(() => document.querySelectorAll('[class*="req"]').length > 0)) break }
  await wait(2500)

  for (const [label, tag] of [['search', 'R9-search'], ['authentication', 'confirmed'], ['product photos', 'missing']]) {
    const picked = await p.evaluate((needle) => {
      const nodes = [...document.querySelectorAll('[class*="node"], [class*="card"], li, button')]
      const el = nodes.find((n) => new RegExp(needle, 'i').test(n.innerText || '') && (n.innerText || '').length < 160)
      if (!el) return false
      el.click()
      return true
    }, label)
    await wait(1800)
    const before = await p.evaluate(() => ({
      toggle: [...document.querySelectorAll('button')].some((n) => /could this be done another way/i.test(n.innerText)),
      selected: (document.querySelector('[class*="selected"], .s-insp h3, .s-insp') || {}).innerText?.slice(0, 60) || null,
    }))
    const box = await p.evaluate(() => {
      const el = [...document.querySelectorAll('button')].find((n) => /could this be done another way/i.test(n.innerText))
      if (!el) return null
      const r = el.getBoundingClientRect()
      return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), w: Math.round(r.width), h: Math.round(r.height) }
    })
    let after = null
    if (box) {
      await p.mouse.move(box.x, box.y)
      await wait(120)
      await p.mouse.down(); await wait(70); await p.mouse.up()
      await wait(8000)
      after = await p.evaluate(() => {
        const opts = document.querySelectorAll('.adv-option').length
        const blocks = document.querySelectorAll('.adv-block').length
        const panel = document.querySelector('.adv-block')
        const r = panel ? panel.getBoundingClientRect() : null
        return {
          options: opts, blocks,
          inView: r ? r.top >= 0 && r.top < innerHeight : null,
          top: r ? Math.round(r.top) : null,
          text: panel ? panel.innerText.replace(/\s+/g, ' ').slice(0, 140) : null,
        }
      })
    }
    stamp(tag, { picked, before, box, after })
    await p.screenshot({ path: `/tmp/adv-${tag}-${width}.png` })
    // close again before the next one
    if (box) { await p.mouse.move(box.x, box.y); await wait(100); await p.mouse.down(); await wait(60); await p.mouse.up(); await wait(600) }
  }
} catch (error) {
  stamp('RUN ERROR', { m: String(error.message).slice(0, 160) })
}
stamp('errors', errs.slice(0, 3))
try { await b.close() } catch { /* gone */ }
