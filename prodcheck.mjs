import puppeteer from 'puppeteer-core'
import fs from 'fs'
const LOG = '/tmp/prod-check.log'
fs.writeFileSync(LOG, '')
const log = (...a) => { const l = a.join(' '); fs.appendFileSync(LOG, l + '\n'); console.log(l) }
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const URL = 'https://briefready-scope-twin-1ccv.vercel.app/'
const BRIEF = 'E-commerce website with user authentication, product listings, shopping cart and checkout. Subscription payments with recurring billing for the monthly coffee box.'
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage', '--hide-scrollbars'], defaultViewport: { width: 1440, height: 900 } })
const tourOff = () => { localStorage.setItem('briefready:tour:v1', JSON.stringify({ visited: true, completed: true })) }
const clickText = async (p, re) => p.evaluate((s) => {
  const r = new RegExp(s, 'i')
  const el = [...document.querySelectorAll('button, a, [role=button]')].find((x) => r.test((x.innerText || '').trim()))
  if (el) { el.click(); return true }
  return false
}, re.source)
const until = async (p, test, tries = 60, gap = 500) => { for (let i = 0; i < tries; i += 1) { if (await p.evaluate(test)) return true; await wait(gap) } return false }

// ---- 1. a stranger's browser
const p = await b.newPage()
await p.evaluateOnNewDocument(tourOff)
await p.goto(URL, { waitUntil: 'domcontentloaded' })
await wait(2000)
log('landing buttons:', JSON.stringify(await p.evaluate(() => [...document.querySelectorAll('button')].map((x) => x.innerText.trim()).filter(Boolean).slice(0, 12))))
log('auth fields on landing:', await p.evaluate(() => document.querySelectorAll('input[type=email], input[type=password]').length))
await clickText(p, /explore on my own|start guided tour/i)
await wait(1200)
await p.type('#brief-input', BRIEF)
await wait(300)
await clickText(p, /analyse brief/)
const ok = await until(p, () => document.querySelectorAll('.s-req').length > 0, 90, 500)
log('analysis returned:', ok, 'requirements:', await p.evaluate(() => document.querySelectorAll('.s-req').length))
log('round-3 markers:', JSON.stringify(await p.evaluate(() => ({
  exportButton: [...document.querySelectorAll('button')].some((x) => /^export$/i.test((x.innerText || '').trim())),
  scenarios: [...document.querySelectorAll('button')].some((x) => /^scenarios$/i.test((x.innerText || '').trim())),
  advisor: /could this be done another way/i.test(document.body.innerText),
  steps: [...document.querySelectorAll('.rail a, .rail li, nav a')].map((x) => x.innerText.trim().replace(/\s+/g, ' ')).slice(0, 8),
}))))
const tokens = await p.evaluate(() => ({ owner: localStorage.getItem('briefready:owner:v1'), projects: localStorage.getItem('briefready:projects:v1') }))
const pid = JSON.parse(tokens.projects || '[]')?.[0]?.id || null
log('owner token:', tokens.owner, 'project id:', pid)
await p.screenshot({ path: '/tmp/prod-1-analysed.png' })

// ---- 2. save a scenario, then reload
log('storage keys:', JSON.stringify(await p.evaluate(() => Object.keys(localStorage))))
await p.screenshot({ path: '/tmp/prod-1b-before-sheet.png' })
await clickText(p, /^scenarios$/i)
const sheet = await until(p, () => Boolean(document.querySelector('.s-sheet')), 25, 400)
log('scenarios sheet open:', sheet)
if (sheet) {
  log('sheet text:', await p.evaluate(() => document.querySelector('.s-sheet').innerText.replace(/\n+/g, ' | ').slice(0, 300)))
  const typed = await p.evaluate(() => {
    const el = document.querySelector('#scenario-name')
    if (!el) return false
    const proto = window.HTMLInputElement.prototype
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, 'Live check')
    el.dispatchEvent(new Event('input', { bubbles: true }))
    return true
  })
  log('typed scenario name:', typed)
}
await wait(300)
await clickText(p, /save scenario/i)
const saved = await until(p, () => /SAVED SCENARIOS · 1/i.test(document.body.innerText), 20, 400)
log('scenario saved in sheet:', saved)
await p.screenshot({ path: '/tmp/prod-2-scenario.png' })
await clickText(p, /^close$/i)
await wait(400)
await p.reload({ waitUntil: 'domcontentloaded' })
await wait(2500)
const after = await p.evaluate(() => ({ reqs: document.querySelectorAll('.s-req').length, hasBrief: Boolean(document.querySelector('#brief-input')), text: document.body.innerText.slice(0, 0) }))
log('after reload, requirements on screen:', JSON.stringify(after))
await clickText(p, /^scenarios$/i)
await wait(1200)
log('after reload, saved scenarios:', await p.evaluate(() => { const m = document.body.innerText.match(/SAVED SCENARIOS · (\d+)/i); return m ? m[1] : 'none' }))
await p.screenshot({ path: '/tmp/prod-3-after-reload.png' })
await clickText(p, /^close$/i)

// ---- 3. share link, opened with no account
await wait(300)
await clickText(p, /^export$/i)
await until(p, () => Boolean(document.querySelector('.bd-doc')), 30, 400)
await clickText(p, /create a share link/i)
const linkOk = await until(p, () => /\/s\/[0-9a-z]+/i.test(document.body.innerText), 30, 400)
const shareUrl = await p.evaluate(() => { const m = document.body.innerText.match(/https?:\/\/\S*\/s\/[0-9a-z]+/i); return m ? m[0] : (document.body.innerText.match(/\/s\/[0-9a-z]+/i) || [''])[0] })
log('share link:', shareUrl, 'found:', linkOk)
await p.screenshot({ path: '/tmp/prod-4-share.png' })

// ---- 4. the same project on a machine with no local cache, only the token
const p2 = await b.newPage()
await p2.evaluateOnNewDocument(tourOff)
await p2.evaluateOnNewDocument(`localStorage.setItem('briefready:owner:v1', '${tokens.owner}')`)
await p2.goto(URL, { waitUntil: 'domcontentloaded' })
await wait(3000)
log('second machine, projects list:', await p2.evaluate(() => document.body.innerText.match(/PROJECTS[\s\S]{0,200}/i)?.[0]?.replace(/\n+/g, ' | ') || 'no panel'))
await p2.screenshot({ path: '/tmp/prod-5-second-machine.png' })

// ---- 5. the share page in a browser that has never seen the app
if (shareUrl) {
  const p3 = await b.newPage()
  const full = shareUrl.startsWith('http') ? shareUrl : URL.replace(/\/$/, '') + shareUrl
  await p3.goto(full, { waitUntil: 'domcontentloaded' })
  await wait(2500)
  log('share page:', full, JSON.stringify(await p3.evaluate(() => ({
    authFields: document.querySelectorAll('input[type=email], input[type=password]').length,
    mentionsBrief: /E-commerce website/i.test(document.body.innerText),
    reqs: document.querySelectorAll('.s-req').length,
    head: document.body.innerText.slice(0, 180).replace(/\n+/g, ' | '),
  }))))
  await p3.screenshot({ path: '/tmp/prod-6-share-page.png' })
}
await b.close()
log('done')
