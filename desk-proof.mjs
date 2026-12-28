import puppeteer from 'puppeteer-core'

const URL = 'https://briefready-scope-twin-1ccv.vercel.app/'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const log = (what, extra) => console.log(`${new Date().toISOString().slice(11, 23)} ${what}${extra !== undefined ? ' ' + JSON.stringify(extra) : ''}`)

const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: { width: 1280, height: 800 } })
const p = await b.newPage()
await p.setCacheEnabled(false)
let advReq = 0
p.on('request', (r) => { if (/\/api\/advisor/.test(r.url())) advReq = Date.now() })
p.on('response', (r) => { if (/\/api\/advisor/.test(r.url())) log('advisor network', { ms: Date.now() - advReq, status: r.status() }) })

await p.goto(URL, { waitUntil: 'domcontentloaded' })
await wait(2200)
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /skip|explore on my own/i.test(n.innerText)); if (el) el.click() })
await wait(600)
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /use example brief/i.test(n.innerText)); if (el) el.click() })
await wait(500)
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /analyse brief/i.test(n.innerText)); if (el) el.click() })
await p.waitForSelector('.react-flow__node', { timeout: 45000 }).catch(() => {})
await wait(2500)

// Click a graph node by id, retrying until the hit test and the inspector agree.
async function clickNode(id) {
  for (let attempt = 0; attempt < 6; attempt++) {
    const box = await p.evaluate((id) => {
      const el = document.querySelector(`.react-flow__node[data-id="${id}"]`)
      if (!el) return null
      el.scrollIntoView({ block: 'center' })
      return null
    }, id)
    await wait(500)
    const probe = await p.evaluate((id) => {
      const el = document.querySelector(`.react-flow__node[data-id="${id}"]`)
      if (!el) return null
      const r = el.getBoundingClientRect()
      const x = Math.round(r.left + r.width / 2)
      const y = Math.round(r.top + r.height / 2)
      const hit = document.elementFromPoint(x, y)
      const owner = hit && hit.closest('.react-flow__node')
      return { x, y, hitId: owner && owner.getAttribute('data-id'), text: (el.innerText || '').replace(/\s+/g, ' ').slice(0, 44) }
    }, id)
    if (!probe) { log(`node ${id} not found`); return null }
    if (probe.hitId !== id) { log(`retry ${id}`, { hitId: probe.hitId, at: [probe.x, probe.y] }); continue }
    await p.mouse.move(probe.x, probe.y); await wait(120)
    await p.mouse.down(); await wait(90); await p.mouse.up()
    await wait(1300)
    const title = await p.evaluate(() => (document.querySelector('.s-insp-title') || {}).textContent?.trim() || null)
    if (title && probe.text.toLowerCase().includes(title.toLowerCase().slice(0, 12))) { log(`selected ${id}`, { title }); return { id, title } }
    log(`mismatch ${id}`, { clicked: probe.text, title })
    return { id, title }
  }
  return null
}

async function advisor(id, shot) {
  const box = await p.evaluate(() => {
    const el = document.querySelector('.adv-toggle')
    if (!el) return null
    el.scrollIntoView({ block: 'center' })
    const r = el.getBoundingClientRect()
    return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), label: el.innerText, expanded: el.getAttribute('aria-expanded') }
  })
  if (!box) { log(`${id} no advisor toggle`); return }
  await wait(400)
  const t = Date.now()
  await p.mouse.move(box.x, box.y); await wait(100)
  await p.mouse.down(); await wait(80); await p.mouse.up()
  let filledMs = null, settled = null
  for (let i = 0; i < 80; i++) {
    await wait(250)
    const s = await p.evaluate(() => ({
      options: document.querySelectorAll('.adv-option').length,
      loading: /Working through the options/.test((document.querySelector('.adv') || {}).innerText || ''),
    }))
    if (s.options > 0) { filledMs = Date.now() - t; settled = 'options'; break }
    if (!s.loading && i > 3) { filledMs = Date.now() - t; settled = 'no-options-line'; break }
  }
  const state = await p.evaluate(() => {
    const first = document.querySelector('.adv-option')
    const r = first && first.getBoundingClientRect()
    const empty = document.querySelector('.adv .s-empty')
    return {
      options: document.querySelectorAll('.adv-option').length,
      emptyLine: empty ? empty.innerText.trim().slice(0, 140) : null,
      firstOptionTop: r ? Math.round(r.top) : null,
      firstOptionVisible: r ? r.top < window.innerHeight && r.bottom > 0 : null,
      viewport: window.innerHeight,
      text: (document.querySelector('.adv') || {}).innerText?.replace(/\s+/g, ' ').slice(0, 260) || null,
    }
  })
  log(`${id} advisor`, { filledMs, settled, ...state })
  if (shot) await p.screenshot({ path: shot })
}

await clickNode('R10')
await advisor('R10', '/tmp/desk-a.png')
await clickNode('R1')
await advisor('R1', null)
await clickNode('R6')
await advisor('R6', '/tmp/desk-b.png')
await b.close()
