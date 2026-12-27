import puppeteer from 'puppeteer-core'

const base = process.env.BASE || 'http://127.0.0.1:8000'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const stamp = (what, extra) => console.log(`${new Date().toISOString().slice(11, 23)} ${what}${extra ? ' ' + JSON.stringify(extra) : ''}`)

const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: { width: 1440, height: 900 } })
const p = await b.newPage()
const errors = []
p.on('pageerror', (e) => { errors.push(String(e.message).slice(0, 160)); stamp('PAGEERROR', { m: String(e.message).slice(0, 160) }) })
p.on('console', (m) => { if (m.type() === 'error') stamp('CONSOLE', { t: m.text().slice(0, 160) }) })

const clickText = async (re, tag) => {
  const ok = await p.evaluate((src) => {
    const rx = new RegExp(src, 'i')
    const el = [...document.querySelectorAll('button, a')].find((n) => rx.test((n.innerText || '').trim()))
    if (!el) return false
    el.click()
    return true
  }, re.source || re)
  stamp('click ' + tag, { ok })
  return ok
}

try {
  await p.goto(base + '/', { waitUntil: 'domcontentloaded' })
  await wait(2000)
  await clickText(/skip|explore on my own/i, 'welcome')
  await wait(800)
  await clickText(/use example brief/i, 'example')
  await wait(600)
  await clickText(/analyse brief/i, 'analyse')
  await p.waitForFunction(() => document.querySelectorAll('.s-req, [class*="req-"]').length > 0, { timeout: 60000 })
  await wait(3000)
  stamp('analysed')

  // his shell's overflow menu: the button that opens "more actions"
  const opened = await p.evaluate(() => {
    const btn = document.querySelector('[aria-label="More actions"]')
    if (!btn) return false
    btn.click()
    return true
  })
  stamp('more menu', { opened })
  await wait(900)
  const items = await p.evaluate(() => [...document.querySelectorAll('.s-menu-item')].map((n) => n.innerText.trim()))
  stamp('menu items', items)
  await p.screenshot({ path: '/tmp/shell-menu.png' })

  for (const [re, tag] of [[/four reviewers/i, 'reviewers'], [/^scenarios$/i, 'scenarios'], [/export the brief/i, 'export']]) {
    const ok = await clickText(re, tag)
    await wait(ok ? 6000 : 0)
    const state = await p.evaluate(() => ({
      sheet: (document.querySelector('.s-sheet-top h2') || {}).innerText || null,
      boundary: /Something in this screen broke/.test(document.body.innerText),
    }))
    stamp('sheet ' + tag, state)
    await p.screenshot({ path: `/tmp/shell-${tag}.png` })
    await clickText(/^close$/i, 'close ' + tag)
    await wait(800)
    await p.evaluate(() => { const btn = document.querySelector('[aria-label="More actions"]'); if (btn) btn.click() })
    await wait(700)
  }
} catch (error) {
  stamp('RUN ERROR', { m: String(error.message).slice(0, 160) })
}
stamp('errors', errors.slice(0, 4))
try { await b.close() } catch { /* gone */ }
