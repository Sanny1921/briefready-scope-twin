import puppeteer from 'puppeteer-core'

const URL = 'https://briefready-scope-twin-1ccv.vercel.app/'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const log = (what, extra) => console.log(`${new Date().toISOString().slice(11, 23)} ${what}${extra !== undefined ? ' ' + JSON.stringify(extra) : ''}`)

async function boot(width, height, { fail = {} } = {}) {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: { width, height } })
  const p = await b.newPage()
  await p.setCacheEnabled(false)
  const budget = { ...fail }
  let allow = false
  await p.setRequestInterception(true)
  p.on('request', (r) => {
    const path = r.url().split('/api/')[1]
    if (path && budget[path] > 0 && !allow) {
      budget[path] -= 1
      log('  fail', { path, left: budget[path] })
      r.abort('failed')
      return
    }
    r.continue()
  })
  await p.goto(URL, { waitUntil: 'domcontentloaded' })
  await wait(2200)
  await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /skip|explore on my own/i.test(n.innerText)); if (el) el.click() })
  await wait(600)
  await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /use example brief/i.test(n.innerText)); if (el) el.click() })
  await wait(500)
  await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((n) => /analyse brief/i.test(n.innerText)); if (el) el.click() })
  await p.waitForSelector('.react-flow__node', { timeout: 60000 }).catch(() => {})
  await wait(3500)
  return { b, p, release: () => { allow = true } }
}

async function clickText(p, re) {
  const box = await p.evaluate((src) => {
    const re = new RegExp(src, 'i')
    const el = [...document.querySelectorAll('button, a, [role="menuitem"]')].find((n) => re.test((n.innerText || '').trim()))
    if (!el) return null
    el.scrollIntoView({ block: 'center' })
    const r = el.getBoundingClientRect()
    return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), text: el.innerText.trim().slice(0, 40) }
  }, re.source)
  if (!box) return null
  await wait(300)
  await p.mouse.move(box.x, box.y); await wait(90)
  await p.mouse.down(); await wait(70); await p.mouse.up()
  return box.text
}

const WIDTH = Number(process.argv[2] || 390)
const HEIGHT = WIDTH === 390 ? 780 : 900
const MODE = process.argv[3] || 'reviewers'

// 1. Reviewers with two failed calls, then a retry that works.
if (MODE === 'reviewers') {
  const w = WIDTH
  const h = HEIGHT
  const { b, p, release } = await boot(w, h, { fail: { personas: 2 } })
  await p.evaluate(() => { const el = document.querySelector('[aria-label="More actions"]'); if (el) el.click() })
  await wait(700)
  await clickText(p, /four reviewers/)
  let state = null
  for (let i = 0; i < 30; i++) {
    await wait(500)
    state = await p.evaluate(() => {
      const t = document.body.innerText.replace(/\s+/g, ' ')
      return { error: /could not read this plan/i.test(t), retry: /Try again/.test(t), loading: /reading the plan/.test(t) }
    })
    if (state.error) break
  }
  log(`W=${w} reviewers failed`, state)
  await p.screenshot({ path: `/tmp/err-personas-${w}.png` })
  release()
  await clickText(p, /^try again$/)
  let after = null
  for (let i = 0; i < 30; i++) {
    await wait(500)
    after = await p.evaluate(() => {
      const t = document.body.innerText.replace(/\s+/g, ' ')
      return { error: /could not read this plan/i.test(t), sheet: /Four reviewers|The four reviewers/i.test(t), summary: /SUMMARY|Summary/.test(t) }
    })
    if (after.sheet && !after.error) break
  }
  log(`W=${w} reviewers after retry`, after)
  await p.screenshot({ path: `/tmp/err-personas-retry-${w}.png` })
  await b.close()
}

// 2. Scenarios sheet with the store list failing: an error line, not "0 saved".
if (MODE === 'scenarios') {
  const { b, p, release } = await boot(1280, 900, { fail: { scenarios: 1 } })
  await wait(6000)
  await p.evaluate(() => { const el = document.querySelector('[aria-label="More actions"]'); if (el) el.click() })
  await wait(700)
  await clickText(p, /^scenarios$/)
  let state = null
  for (let i = 0; i < 30; i++) {
    await wait(500)
    state = await p.evaluate(() => {
      const t = document.body.innerText.replace(/\s+/g, ' ')
      return { error: /could not be read/i.test(t), zero: /Saved scenarios · 0/.test(t), retry: /Try again/.test(t) }
    })
    if (state.error) break
  }
  log('scenarios list failed', state)
  await p.screenshot({ path: '/tmp/err-scenarios-1280.png' })
  release()
  await clickText(p, /^try again$/)
  let after = null
  for (let i = 0; i < 20; i++) {
    await wait(500)
    after = await p.evaluate(() => ({ error: /could not be read/i.test(document.body.innerText) }))
    if (!after.error) break
  }
  log('scenarios after retry', after)
  await p.screenshot({ path: '/tmp/err-scenarios-retry-1280.png' })
  await b.close()
}
