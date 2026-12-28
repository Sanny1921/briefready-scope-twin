import puppeteer from 'puppeteer-core'

const URL = 'https://briefready-scope-twin-1ccv.vercel.app/'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const widths = process.argv.slice(2).map(Number)
const log = (what, extra) => console.log(`${what}${extra !== undefined ? ' ' + JSON.stringify(extra) : ''}`)

const PROBE = () => {
  const vw = window.innerWidth
  const vh = window.innerHeight
  const out = { hScroll: document.documentElement.scrollWidth > vw + 2, offRight: [], offLeft: [], tiny: [], clipped: [] }
  const label = (el) => `${el.tagName.toLowerCase()}.${(el.className || '').toString().split(' ').filter(Boolean).slice(0, 2).join('.')}`
  for (const el of document.querySelectorAll('body *')) {
    const s = getComputedStyle(el)
    if (s.display === 'none' || s.visibility === 'hidden' || Number(s.opacity) === 0) continue
    const r = el.getBoundingClientRect()
    if (r.width < 1 || r.height < 1) continue
    const text = (el.innerText || '').trim().replace(/\s+/g, ' ')
    if (r.right > vw + 2 && !el.closest('.react-flow') && !el.closest('[class*="table-scroll"]') && text) out.offRight.push({ el: label(el), right: Math.round(r.right), text: text.slice(0, 40) })
    if (r.left < -2 && text) out.offLeft.push({ el: label(el), left: Math.round(r.left), text: text.slice(0, 40) })
    if (el.children.length === 0 && text && parseFloat(s.fontSize) < 10) out.tiny.push({ el: label(el), size: s.fontSize, text: text.slice(0, 30) })
    if (el.children.length === 0 && text && el.scrollWidth > el.clientWidth + 2 && s.overflow === 'hidden') out.clipped.push({ el: label(el), text: text.slice(0, 30) })
  }
  const uniq = (list) => {
    const seen = new Set()
    return list.filter((item) => {
      const key = JSON.stringify(item)
      if (seen.has(key)) return false
      seen.add(key)
      return true
    }).slice(0, 6)
  }
  return {
    hScroll: out.hScroll,
    offRight: uniq(out.offRight),
    offLeft: uniq(out.offLeft),
    tiny: uniq(out.tiny),
    clipped: uniq(out.clipped),
    vw,
    vh,
  }
}

const clickText = async (p, re) => p.evaluate((src) => {
  const rx = new RegExp(src, 'i')
  const el = [...document.querySelectorAll('button, a, [role="menuitem"]')].find((n) => rx.test((n.innerText || '').trim()) && n.getBoundingClientRect().width > 0)
  if (!el) return null
  el.scrollIntoView({ block: 'center' })
  const r = el.getBoundingClientRect()
  return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), text: (el.innerText || '').trim().slice(0, 30) }
}, re.source)

const press = async (p, box) => {
  if (!box) return false
  await wait(250)
  await p.mouse.move(box.x, box.y); await wait(80)
  await p.mouse.down(); await wait(60); await p.mouse.up()
  return true
}

for (const w of widths) {
  const h = w <= 480 ? 780 : w <= 1024 ? 800 : 900
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: { width: w, height: h } })
  const p = await b.newPage()
  await p.setCacheEnabled(false)
  await p.goto(URL, { waitUntil: 'domcontentloaded' })
  await wait(1800)
  const shot = async (state) => {
    const probe = await p.evaluate(PROBE)
    const flags = [probe.hScroll ? 'hScroll' : null, probe.offRight.length ? 'offRight' : null, probe.offLeft.length ? 'offLeft' : null, probe.tiny.length ? 'tiny' : null, probe.clipped.length ? 'clipped' : null].filter(Boolean)
    log(`${w} ${state} [${flags.join(',')}] ${probe.offRight.map((x) => x.el + ':' + x.right).slice(0, 2).join(' ')} ${probe.offLeft.map((x) => x.el).slice(0, 1).join(' ')}`)
    ;(await import('node:fs')).appendFileSync('/tmp/sweep-log.jsonl', JSON.stringify({ w, state, ...probe }) + '\n')
    await p.screenshot({ path: `/tmp/sweep-${w}-${state}.png` })
    return probe
  }
  // 1. brief screen
  await shot('1brief')
  await press(p, await clickText(p, /skip|explore on my own/))
  await wait(400)
  await press(p, await clickText(p, /use example brief/))
  await wait(400)
  await shot('2brief-filled')
  await press(p, await clickText(p, /analyse brief/))
  await p.waitForSelector('.react-flow__node', { timeout: 60000 }).catch(() => {})
  await wait(3000)
  await shot('3graph')
  // 4. requirement detail
  const node = await p.evaluate(() => {
    for (const el of document.querySelectorAll('.react-flow__node')) {
      const r = el.getBoundingClientRect()
      const x = Math.round(r.left + r.width / 2)
      const y = Math.round(r.top + r.height / 2)
      if (x > 4 && x < window.innerWidth - 4 && y > 60 && y < window.innerHeight - 4 && document.elementFromPoint(x, y)?.closest('.react-flow__node') === el) return { x, y }
    }
    return null
  })
  await press(p, node)
  await wait(1600)
  await shot('4detail')
  await press(p, await clickText(p, /could this be done another way/))
  await wait(3000)
  await shot('5advisor')
  // 6. impact
  await press(p, await clickText(p, /try one/))
  await wait(1200)
  await press(p, await clickText(p, /simulate impact/))
  await wait(4500)
  await shot('6impact')
  // 7. scenarios
  await p.evaluate(() => document.querySelector('[aria-label="More actions"]')?.click())
  await wait(700)
  await press(p, await clickText(p, /^scenarios$/))
  await wait(3500)
  await shot('7scenarios')
  await press(p, await clickText(p, /^close$/))
  await wait(800)
  // 8. reviewers
  await p.evaluate(() => document.querySelector('[aria-label="More actions"]')?.click())
  await wait(700)
  await press(p, await clickText(p, /four reviewers/))
  await wait(4000)
  await shot('8reviewers')
  await press(p, await clickText(p, /^close$/))
  await wait(800)
  // 9. export
  await p.evaluate(() => document.querySelector('[aria-label="More actions"]')?.click())
  await wait(700)
  await press(p, await clickText(p, /share or export|export the brief/))
  await wait(5000)
  await shot('9export')
  await press(p, await clickText(p, /^close$/))
  await wait(600)
  // 10. guide
  await press(p, await clickText(p, /user guide|open the user guide|guide/))
  await wait(2500)
  await shot('10guide')
  await b.close()
}
