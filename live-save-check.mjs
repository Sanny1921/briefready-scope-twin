import puppeteer from 'puppeteer-core'

const base = process.env.BASE || 'https://briefready-scope-twin-1ccv.vercel.app'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const stamp = (what, extra) => console.log(`${new Date().toISOString().slice(11, 23)} ${what}${extra ? ' ' + JSON.stringify(extra) : ''}`)

const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage'], defaultViewport: { width: 1440, height: 900 } })
const p = await b.newPage()
const errors = []
p.on('pageerror', (e) => errors.push(String(e.message).slice(0, 140)))
p.on('console', (m) => { if (m.type() === 'error') stamp('CONSOLE', { t: m.text().slice(0, 140) }) })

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
  await wait(2200)
  await clickText(/skip|explore on my own/i, 'welcome')
  await wait(700)
  await clickText(/use example brief/i, 'example')
  await wait(600)
  await clickText(/analyse brief/i, 'analyse')
  await p.waitForFunction(() => document.querySelectorAll('[class*="req"]').length > 0, { timeout: 60000 })
  await wait(3000)

  await p.evaluate(() => {
    const el = document.querySelector('[data-tour="change-input"]') || document.querySelector('.s-input')
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
    setter.call(el, 'Let customers pay with UPI at checkout')
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await wait(600)
  await clickText(/simulate impact/i, 'simulate')
  await wait(7000)

  const panel = await p.evaluate(() => ({
    saveBlock: !!document.querySelector('.save-scenario'),
    head: (document.querySelector('.save-scenario-head') || {}).innerText || null,
    buttons: [...document.querySelectorAll('button')].map((n) => n.innerText.trim()).filter((t) => /scenario|apply|discard|report/i.test(t)),
    placeholder: (document.querySelector('.save-scenario input') || {}).placeholder || null,
  }))
  stamp('panel', panel)
  await p.screenshot({ path: '/tmp/live-save-panel.png' })

  await p.evaluate(() => {
    const el = document.querySelector('.save-scenario input')
    if (!el) return
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
    setter.call(el, 'With UPI payments')
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await wait(500)
  await clickText(/^Save to Scenarios$/i, 'save')
  await wait(12000)
  const after = await p.evaluate(() => ({
    toast: (document.querySelector('.s-toast') || {}).innerText || null,
    block: (document.querySelector('.save-scenario') || {}).innerText?.replace(/\s+/g, ' ').slice(0, 160) || null,
  }))
  stamp('after save', after)
  await p.screenshot({ path: '/tmp/live-save-done.png' })

  // open Scenarios from the more menu and look for the row
  await p.evaluate(() => { const btn = document.querySelector('[aria-label="More actions"]'); if (btn) btn.click() })
  await wait(800)
  await clickText(/^Scenarios$/i, 'scenarios')
  await wait(10000)
  const rows = await p.evaluate(() => ({
    sheet: (document.querySelector('.s-sheet-top h2') || {}).innerText || null,
    label: [...document.querySelectorAll('.s-sec-label')].map((n) => n.innerText).join(' | '),
    rows: [...document.querySelectorAll('.proj-item')].map((n) => n.innerText.replace(/\s+/g, ' ').slice(0, 80)),
  }))
  stamp('scenarios', rows)
  await p.screenshot({ path: '/tmp/live-save-scenarios.png' })
} catch (error) {
  stamp('RUN ERROR', { m: String(error.message).slice(0, 160) })
}
stamp('errors', errors.slice(0, 3))
try { await b.close() } catch { /* gone */ }
