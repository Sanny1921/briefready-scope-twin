import puppeteer from 'puppeteer-core'

const URL = process.env.BASE || 'http://127.0.0.1:8000/'
const OUT = '/downloads'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))

const b = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome',
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
  defaultViewport: { width: 1440, height: 1000 },
})
const page = await b.newPage()
const errors = []
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text().slice(0, 200))
})
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message.slice(0, 200)))

const clickText = async (selector, text) => {
  const ok = await page.evaluate(
    (sel, want) => {
      const nodes = [...document.querySelectorAll(sel)]
      const hit = nodes.find((n) => (n.innerText || '').trim().toLowerCase().includes(want.toLowerCase()))
      if (!hit) return false
      hit.scrollIntoView({ block: 'center' })
      hit.click()
      return true
    },
    selector,
    text,
  )
  if (!ok) throw new Error(`no ${selector} with text "${text}"`)
  return ok
}

const log = (...a) => console.log('[e2e]', ...a)

await page.evaluateOnNewDocument(() => {
  localStorage.setItem('briefready:tour:v1', JSON.stringify({ visited: true, completed: true, step: 0 }))
})
await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 60000 })
await page.waitForSelector('#brief-input', { timeout: 30000 })

// 1. a real project, through the real analysis path (model pass included)
await clickText('button', 'Use example brief')
await wait(300)
await clickText('button', 'Analyse brief')
// The pipeline runs in stages (rules, then the model pass, then the engine), so
// the first result is not the last one. Wait for the graph to stop growing.
await page.waitForFunction(
  () => {
    const share = [...document.querySelectorAll('button')].some((node) => (node.innerText || '').trim() === 'Share')
    return share && document.querySelectorAll('.react-flow__node').length > 0
  },
  { timeout: 90000 },
)
await page.evaluate(() => {
  window.__counts = []
  window.__stable = setInterval(() => {
    window.__counts.push(document.querySelectorAll('.react-flow__node').length)
    if (window.__counts.length > 8) window.__counts.shift()
  }, 500)
})
await page.waitForFunction(
  () => {
    const counts = window.__counts || []
    if (counts.length < 6) return false
    return counts.every((value) => value === counts[0])
  },
  { timeout: 90000, polling: 500 },
)
await page.evaluate(() => clearInterval(window.__stable))
log('analysis complete')
await wait(1200)

// 2. Scenarios, from the overflow menu
await page.click('button[aria-label="More actions"]')
await wait(200)
await clickText('button[role="menuitem"]', 'Scenarios')
await page.waitForSelector('.rmv', { timeout: 15000 })
log('removal lab open')

// 3. take a requirement out
const picked = await page.evaluate(() => {
  const items = [...document.querySelectorAll('.rmv-item')]
  const withDependents = items.find((n) => (n.innerText || '').toLowerCase().includes('lines need it'))
  const chosen = withDependents || items[0]
  if (!chosen) return null
  chosen.click()
  return chosen.innerText.trim().split('\n')[0]
})
if (!picked) throw new Error('no requirement rows')
log('picked:', picked)

await page.waitForSelector('.rmv-verdict', { timeout: 20000 })
log('impact in')
await page.waitForFunction(() => document.querySelectorAll('.rmv-option').length >= 2, { timeout: 60000 })
log('replacements in')
await wait(400)

const sheet = await page.$('.s-sheet')
await sheet.screenshot({ path: `${OUT}/rmv-1440-top.png` })
await page.evaluate(() => document.querySelector('.rmv-plan')?.scrollIntoView({ block: 'center' }))
await wait(250)
await sheet.screenshot({ path: `${OUT}/rmv-1440-plan.png` })
await page.evaluate(() => document.querySelector('.rmv-options')?.scrollIntoView({ block: 'start' }))
await wait(250)
await sheet.screenshot({ path: `${OUT}/rmv-1440-options.png` })

// 4. pick a replacement, then keep it as a scenario
const optionName = await page.evaluate(() => {
  const cards = [...document.querySelectorAll('.rmv-option')].filter((n) => !n.classList.contains('rmv-option-none'))
  const first = cards[0]
  if (!first) return null
  const name = first.querySelector('.rmv-option-name')?.innerText
  const btn = [...first.querySelectorAll('button')].find((b) => b.innerText.includes('Use this instead'))
  if (btn) btn.click()
  return name
})
log('replacement chosen:', optionName)
await wait(2500)
await page.evaluate(() => document.querySelector('.rmv-save')?.scrollIntoView({ block: 'center' }))
await wait(200)
await clickText('button', 'Save as a scenario')
await page.waitForSelector('.rmv-saved', { timeout: 45000 })
log('saved:', await page.evaluate(() => document.querySelector('.rmv-saved-name')?.innerText))
await wait(600)
await page.evaluate(() => document.querySelector('.rmv-saved')?.scrollIntoView({ block: 'center' }))
await wait(250)
await sheet.screenshot({ path: `${OUT}/rmv-1440-saved.png` })

// 5. a second removal, a link this time, so the comparison has two
await page.evaluate(() => document.querySelector('.rmv-kinds')?.scrollIntoView({ block: 'start' }))
await clickText('.rmv-kind', 'Dependency links')
await wait(300)
const pickedLink = await page.evaluate(() => {
  const item = document.querySelector('.rmv-item')
  if (!item) return null
  item.click()
  return item.innerText.trim().split('\n')[0]
})
log('picked link:', pickedLink)
await page.waitForFunction(
  (previous) => {
    const title = document.querySelector('.rmv-verdict-title')?.innerText || ''
    return title && title !== previous && document.querySelector('.rmv-save')
  },
  { timeout: 30000 },
  `Without "${picked}"`,
)
await page.waitForFunction(() => document.querySelectorAll('.rmv-option').length >= 2, { timeout: 60000 })
log('link replacements in')
await page.evaluate(() => document.querySelector('.rmv-save')?.scrollIntoView({ block: 'center' }))
await wait(200)
await clickText('button', 'Save as a scenario')
await page.waitForSelector('.rmv-saved', { timeout: 45000 })
log('second saved')

// 6. compare the two kept removals
await wait(800)
await page.evaluate(() => {
  const boxes = [...document.querySelectorAll('.proj-item input[type="checkbox"]')]
  boxes.slice(0, 2).forEach((box) => box.click())
})
await wait(300)
await clickText('button', 'Compare')
await page.waitForSelector('.cmp-table', { timeout: 30000 })
log('compared')
await wait(600)
await page.evaluate(() => document.querySelector('.cmp')?.scrollIntoView({ block: 'start' }))
await wait(250)
await sheet.screenshot({ path: `${OUT}/rmv-1440-compare.png` })

const summary = await page.evaluate(() => ({
  rows: [...document.querySelectorAll('.cmp-row-head .cmp-row-label')].map((n) => n.innerText),
  effortSub: [...document.querySelectorAll('.cmp-cell-sub')].map((n) => n.innerText),
  pick: document.querySelector('.cmp-pick-title')?.innerText,
}))

// 7. the same flow at phone width
await page.setViewport({ width: 390, height: 844 })
await wait(700)
await page.evaluate(() => document.querySelector('.rmv')?.scrollIntoView({ block: 'start' }))
await wait(400)
await sheet.screenshot({ path: `${OUT}/rmv-390-top.png` })
await page.evaluate(() => document.querySelector('.rmv-plan')?.scrollIntoView({ block: 'center' }))
await wait(300)
await sheet.screenshot({ path: `${OUT}/rmv-390-plan.png` })
await page.evaluate(() => document.querySelector('.rmv-options')?.scrollIntoView({ block: 'start' }))
await wait(300)
await sheet.screenshot({ path: `${OUT}/rmv-390-options.png` })

const overflow = await page.evaluate(() => {
  const doc = document.documentElement
  const wide = [...document.querySelectorAll('.rmv *')].filter((n) => n.scrollWidth > n.clientWidth + 2)
  return {
    docOverflow: doc.scrollWidth - doc.clientWidth,
    wide: wide.slice(0, 6).map((n) => `${n.className || n.tagName}:${n.scrollWidth}/${n.clientWidth}`),
  }
})

console.log('[e2e] summary', JSON.stringify(summary, null, 1))
console.log('[e2e] overflow@390', JSON.stringify(overflow))
console.log('[e2e] console errors', JSON.stringify(errors.slice(0, 8)))
await b.close()
