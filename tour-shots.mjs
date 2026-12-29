import puppeteer from 'puppeteer-core'

const URL = 'https://briefready-scope-twin-1ccv.vercel.app/'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const log = (what, extra) => console.log(`${what}${extra !== undefined ? ' ' + JSON.stringify(extra) : ''}`)

const width = Number(process.argv[2] || 1280)
const height = width === 390 ? 780 : 900

const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: { width, height } })
const p = await b.newPage()
await p.setCacheEnabled(false)
await p.goto(URL, { waitUntil: 'domcontentloaded' })
await wait(2000)

// the welcome arrives on its own the first time
const started = await p.evaluate(() => {
  const el = [...document.querySelectorAll('button')].find((n) => /start guided tour/i.test(n.innerText))
  if (!el) return false
  el.click()
  return true
})
log(`${width} tour started from welcome`, started)
if (!started) {
  await p.evaluate(() => document.querySelector('[aria-label="Open the user guide"]')?.click())
  await wait(800)
  await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /start guided tour/i.test(n.innerText)); if (el) el.click() })
}
await wait(1500)

const state = async () => p.evaluate(() => {
  const tip = document.querySelector('.guide-tip, [class*="guide-tip"]')
  const pointer = document.querySelector('.guide-pointer')
  const pr = pointer && pointer.getBoundingClientRect()
  const label = document.querySelector('.guide-pointer-label')
  const eyebrow = document.querySelector('[class*="guide-eyebrow"]')
  const title = document.querySelector('[class*="guide-tip-title"], h3')
  return {
    eyebrow: eyebrow ? eyebrow.innerText.trim() : null,
    title: title ? title.innerText.trim().slice(0, 60) : null,
    pointer: pr ? { x: Math.round(pr.left), y: Math.round(pr.top) } : null,
    pointerLabel: label ? label.innerText.trim() : null,
    next: !!([...document.querySelectorAll('button')].find((n) => /^(next|finish tour)$/i.test(n.innerText.trim()))),
  }
})

const click = async (re) => {
  const found = await p.evaluate((src) => {
    const rx = new RegExp(src, 'i')
    const el = [...document.querySelectorAll('button, [role="button"]')].find((n) => rx.test((n.innerText || '').trim()) && n.getBoundingClientRect().width > 0)
    if (!el) return null
    el.scrollIntoView({ block: 'center' })
    return (el.innerText || '').trim().slice(0, 30)
  }, re.source)
  if (!found) return null
  // A smooth scroll keeps moving after scrollIntoView returns: measure again.
  await wait(600)
  const box = await p.evaluate((src) => {
    const rx = new RegExp(src, 'i')
    const el = [...document.querySelectorAll('button, [role="button"]')].find((n) => rx.test((n.innerText || '').trim()) && n.getBoundingClientRect().width > 0)
    if (!el) return null
    const r = el.getBoundingClientRect()
    return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }
  }, re.source)
  if (!box) return null
  await p.mouse.move(box.x, box.y); await wait(70)
  await p.mouse.down(); await wait(60); await p.mouse.up()
  return box.text
}

const shots = []
const tipText = async () => p.evaluate(() => {
  const tip = document.querySelector('[class*="guide-tip"]')
  return tip ? tip.innerText.replace(/\s+/g, ' ').slice(0, 90) : null
})

const clickNode = async () => {
  const node = await p.evaluate(() => {
    for (const el of document.querySelectorAll('.react-flow__node')) {
      const r = el.getBoundingClientRect()
      const x = Math.round(r.left + r.width / 2)
      const y = Math.round(r.top + r.height / 2)
      if (x > 4 && x < window.innerWidth - 4 && y > 60 && y < window.innerHeight - 4 && document.elementFromPoint(x, y)?.closest('.react-flow__node') === el) return { x, y }
    }
    return null
  })
  if (!node) return null
  await p.mouse.move(node.x, node.y); await wait(100)
  await p.mouse.down(); await wait(80); await p.mouse.up()
  return node
}

const steps = [
  async () => { const r = await click(/use example brief/); await wait(1600); return ['use example', r] },
  async () => { const r = await click(/analyse brief/); await wait(7000); return ['analyse', r] },
  async () => { const r = await click(/^next$/); await wait(1200); return ['next', r] },
  async () => { const r = await clickNode(); await wait(2600); return ['select a card', r] },
  async () => { const r = await click(/^next$/); await wait(1200); return ['next', r] },
  async () => { const r = await click(/could this be done another way/); await wait(4000); return ['open alternatives', r] },
  async () => {
    // type the change: the tour waits for a person to type, so this stands in
    // for the keyboard, not for the tour
    const typed = await p.evaluate(() => {
      const input = document.querySelector('[data-tour="change-input"]')
      if (!input) return null
      input.scrollIntoView({ block: 'center' })
      input.focus()
      return input.value.length
    })
    await wait(400)
    await p.keyboard.type('Add online payments before pickup', { delay: 18 })
    await wait(2200)
    return ['type the change', typed]
  },
  async () => {
    const filled = await p.evaluate(() => {
      const input = document.querySelector('[data-tour="change-input"]')
      if (!input) return null
      if (!input.value.trim()) {
        const proto = input.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype
        const setter = Object.getOwnPropertyDescriptor(proto, 'value').set
        setter.call(input, 'Add online payments before pickup')
        input.dispatchEvent(new Event('input', { bubbles: true }))
      }
      input.scrollIntoView({ block: 'center' })
      return input.value.slice(0, 40)
    })
    await wait(900)
    const r = await click(/simulate impact/)
    await wait(7000)
    return ['simulate', { filled, r }]
  },
  async () => { const r = await click(/^next$/); await wait(1200); return ['next', r] },
  async () => {
    await p.evaluate(() => {
      const input = document.querySelector('.save-scenario input')
      if (input) {
        const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
        setter.call(input, 'Tour scenario')
        input.dispatchEvent(new Event('input', { bubbles: true }))
      }
    })
    await wait(600)
    const r = await click(/save to scenarios/)
    await wait(9000)
    return ['save scenario', r]
  },
  async () => { const r = await click(/^next$/); await wait(1200); return ['next', r] },
  async () => { const r = await click(/create a share link/); await wait(6000); return ['create share link', r] },
]

for (let i = 0; i < steps.length; i += 1) {
  await wait(1200)
  const s = await state()
  const text = await tipText()
  log(`${width} step ${i + 1}`, { pointer: s.pointer, label: s.pointerLabel, text })
  await p.screenshot({ path: `/tmp/tour-${width}-step${i + 1}.png` })
  const guard = await p.evaluate(() => {
    const count = document.querySelector('.guide-count')
    const eyebrow = document.querySelector('.guide-eyebrow')
    const sheetTitles = [...document.querySelectorAll('.s-sheet-title, .sheet-title, [role="dialog"] h2')].map((n) => n.innerText.trim()).filter(Boolean)
    const cta = [...document.querySelectorAll('button')].find((n) => /create a share link|share/i.test((n.innerText || '').trim()) && n.getBoundingClientRect().width > 0)
    let hit = null
    if (cta) {
      const r = cta.getBoundingClientRect()
      const top = document.elementFromPoint(Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2))
      hit = top ? (cta.contains(top) || top.contains(cta)) : false
    }
    return { count: count ? count.innerText : null, eyebrow: eyebrow ? eyebrow.innerText : null, sheets: sheetTitles, ctaText: cta ? cta.innerText.trim().slice(0, 24) : null, ctaClickable: hit }
  })
  log(`${width} guard ${i + 1}`, guard)
  shots.push(`step${i + 1}:${s.pointerLabel || ''}`)
  const [what, result] = await steps[i]()
  log(`${width} action ${i + 1}`, { what, result })
}
// completion, then a restart from the guide
await wait(2500)
const done = await p.evaluate(() => {
  const t = document.body.innerText.replace(/\s+/g, ' ')
  const buttons = [...document.querySelectorAll('.guide-complete button')].map((n) => n.innerText.trim())
  const card = document.querySelector('.guide-card')
  return { complete: /you.?re ready to simulate|Restart Tour/i.test(t), buttons, card: card ? card.innerText.slice(0, 80) : null }
})
log(`${width} completion`, done)
await p.screenshot({ path: `/tmp/tour-${width}-complete.png` })
await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /restart tour/i.test(n.innerText)); if (el) el.click() })
await wait(2500)
const restarted = await p.evaluate(() => {
  const card = document.querySelector('.guide-card')
  const eyebrow = document.querySelector('.guide-eyebrow')
  return { eyebrow: eyebrow ? eyebrow.innerText : null, card: card ? card.innerText.replace(/\s+/g, ' ').slice(0, 90) : null }
})
log(`${width} restarted`, restarted)
await p.screenshot({ path: `/tmp/tour-${width}-restart.png` })
log(`${width} shots`, shots)
await b.close()
