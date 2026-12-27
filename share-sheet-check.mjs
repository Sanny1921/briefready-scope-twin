// Verify the share sheet: a good link never shows an error, a real failure does,
// the clipboard degrades to a note, and both file formats download.
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
import path from 'node:path'

const BASE = process.env.BASE || 'http://127.0.0.1:8000'
const mode = process.argv[2] || 'desktop'
const clipboard = process.argv[3] || 'granted'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const stamp = (what, extra) => console.log(`${what}${extra ? ' ' + JSON.stringify(extra) : ''}`)

const width = mode === 'phone' ? 390 : 1280
const height = mode === 'phone' ? 844 : 900
const shot = `/tmp/verify-${mode}-${clipboard}.png`
const downloadDir = fs.mkdtempSync('/tmp/dl-')

const b = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome',
  userDataDir: '/tmp/br-verify-' + Date.now(),
  defaultViewport: { width, height, isMobile: mode === 'phone', hasTouch: mode === 'phone', deviceScaleFactor: mode === 'phone' ? 2 : 1 },
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'],
})
const ctx = b.defaultBrowserContext()
await ctx.overridePermissions(BASE, clipboard === 'granted' ? ['clipboard-read', 'clipboard-write', 'clipboard-sanitized-write'] : [])

const p = await b.newPage()
const client = await p.createCDPSession()
await client.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloadDir, eventsEnabled: true })
const calls = []
p.on('response', async (r) => {
  if (!/\/api\/export/.test(r.url())) return
  let body = ''
  try { body = (await r.text()).slice(0, 110) } catch (e) { body = '?' }
  calls.push(`${r.status()} ${body.replace(/\s+/g, ' ')}`)
})
p.on('pageerror', (e) => stamp('PAGEERROR', { m: String(e.message).slice(0, 200) }))

const state = () => p.evaluate(() => {
  const err = document.querySelector('.xp-error')
  const input = document.querySelector('.xp-link-input')
  return {
    banner: err ? err.innerText.replace(/\s+/g, ' ').trim() : null,
    bannerWhere: err ? err.getAttribute('data-error') : null,
    sentence: err && err.querySelector('.failure-sentence') ? err.querySelector('.failure-sentence').innerText.trim() : null,
    link: input ? input.value : null,
    selection: input ? input.value.slice(input.selectionStart, input.selectionEnd) : null,
    buttons: [...document.querySelectorAll('.xp button, .xp-link button')].map((n) => n.innerText.trim()),
    note: document.querySelector('.xp-copy-note') ? document.querySelector('.xp-copy-note').innerText.trim() : null,
  }
})

const click = (src) => p.evaluate((s) => {
  const rx = new RegExp(s, 'i')
  const el = [...document.querySelectorAll('button, a')].find((n) => rx.test((n.innerText || '').trim()))
  if (!el) return false
  el.click()
  return true
}, src)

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
  stamp('sheet open', await state())

  // 1. a good link
  await click('create a share link')
  await p.waitForFunction(() => !!document.querySelector('.xp-link-input'), { timeout: 30000 })
  await wait(1200)
  stamp('after create', await state())

  // 2. copy with the clipboard allowed or denied
  await click('copy link|copied')
  await wait(1200)
  stamp('after copy', await state())

  // 3. the file row, on the same sheet that holds a good link
  await click('^PDF$')
  await wait(6000)
  const files = fs.readdirSync(downloadDir).filter((f) => !f.endsWith('.crdownload'))
  const pdf = files.find((f) => f.endsWith('.pdf'))
  const head = pdf ? fs.readFileSync(path.join(downloadDir, pdf)).slice(0, 4).toString('latin1') : null
  stamp('after pdf', { ...(await state()), files, head })
  await click('^Word$')
  await wait(6000)
  const files2 = fs.readdirSync(downloadDir).filter((f) => !f.endsWith('.crdownload'))
  const docx = files2.find((f) => f.endsWith('.docx'))
  stamp('after word', { files: files2, docxHead: docx ? fs.readFileSync(path.join(downloadDir, docx)).slice(0, 2).toString('latin1') : null, ...(await state()) })

  await p.screenshot({ path: shot })
  stamp('export calls', calls)
  stamp('screenshot', { shot })
} catch (e) {
  stamp('THREW', { m: String(e.message).slice(0, 300) })
  stamp('state', await state().catch(() => null))
} finally {
  await b.close()
}
