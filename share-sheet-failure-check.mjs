// The other half: a genuine failure still shows, under the row that failed,
// with a sentence, and a good link next to it is not blamed.
import puppeteer from 'puppeteer-core'

const BASE = process.env.BASE || 'http://127.0.0.1:8000'
const mode = process.argv[2] || 'desktop'
const width = mode === 'phone' ? 390 : 1280
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const stamp = (what, extra) => console.log(`${what}${extra ? ' ' + JSON.stringify(extra) : ''}`)

const b = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome',
  userDataDir: '/tmp/br-fail-' + Date.now(),
  defaultViewport: { width, height: mode === 'phone' ? 844 : 900, isMobile: mode === 'phone', hasTouch: mode === 'phone', deviceScaleFactor: mode === 'phone' ? 2 : 1 },
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'],
})
const p = await b.newPage()
const state = () => p.evaluate(() => {
  const err = document.querySelector('.xp-error')
  return {
    banner: err ? err.innerText.replace(/\s+/g, ' ').trim() : null,
    where: err ? err.getAttribute('data-error') : null,
    sentence: err && err.querySelector('.failure-sentence') ? err.querySelector('.failure-sentence').innerText.trim() : null,
    link: document.querySelector('.xp-link-input') ? document.querySelector('.xp-link-input').value : null,
    retry: err && err.querySelector('.failure-btn') ? err.querySelector('.failure-btn').innerText.trim() : null,
  }
})
const click = (src) => p.evaluate((s) => {
  const rx = new RegExp(s, 'i')
  const el = [...document.querySelectorAll('button, a')].find((n) => rx.test((n.innerText || '').trim()))
  if (!el) return false
  el.click()
  return true
}, src)

let block = null
await p.setRequestInterception(true)
p.on('request', (r) => {
  const body = r.postData() || ''
  if (block && r.url().includes('/api/export') && body.includes(block)) return r.abort('failed')
  return r.continue()
})

try {
  await p.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 45000 })
  await wait(2200)
  await click('skip|explore on my own'); await wait(700)
  await click('use example brief'); await wait(600)
  await click('analyse brief')
  await p.waitForFunction(() => !!document.querySelector('.s-share-btn'), { timeout: 60000 })
  await wait(1200)
  await p.click('.s-share-btn')
  await wait(2500)

  await click('create a share link')
  await p.waitForFunction(() => !!document.querySelector('.xp-link-input'), { timeout: 30000 })
  await wait(800)
  stamp('good link, no failure', await state())

  // A new link that really fails.
  block = '"share"'
  await click('^New link$')
  await wait(2500)
  stamp('share failed', await state())

  // Retry from the panel itself.
  block = null
  await click('try again')
  await wait(4000)
  stamp('retry ok', await state())

  // A PDF that really fails.
  block = '"download"'
  await click('^PDF$')
  await wait(2500)
  stamp('pdf failed', await state())
  await p.screenshot({ path: `/tmp/fail-${mode}.png` })

  block = null
  await click('try again')
  await wait(4000)
  stamp('pdf retry', await state())
} catch (e) {
  stamp('THREW', { m: String(e.message).slice(0, 300) })
  stamp('state', await state().catch(() => null))
} finally {
  await b.close()
}
