import puppeteer from 'puppeteer-core'
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage'] })
const p = await b.newPage()
await p.goto('file:///workspace/briefready-live/docs/submission.html', { waitUntil: 'load' })
await p.pdf({ path: '/workspace/briefready-live/docs/briefready-submission.pdf', format: 'A4', printBackground: true, margin: { top: '0mm', bottom: '0mm', left: '0mm', right: '0mm' } })
await b.close()
console.log('printed')
