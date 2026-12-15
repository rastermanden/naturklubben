import { chromium } from 'playwright-core'
import fs from 'fs'

const ts = process.argv.slice(2).map(Number).filter((n) => !Number.isNaN(n))
if (ts.length === 0) {
  console.error('brug: node still.mjs <sekund> [sekund ...]')
  process.exit(1)
}

const chrome =
  process.env.CHROME ||
  [
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ].find((p) => fs.existsSync(p))
if (!chrome) {
  console.error('Sæt CHROME til stien til Chrome eller Chromium.')
  process.exit(1)
}

const outdir = process.env.STILLS || 'stills'
fs.mkdirSync(outdir, { recursive: true })
const b = await chromium.launch({
  executablePath: chrome,
  args: ['--no-sandbox', '--font-render-hinting=none'],
})
const pg = await b.newPage({ viewport: { width: 1920, height: 1080 } })
pg.on('pageerror', (e) => console.log('ERR', e.message))
pg.on('console', (m) => {
  if (m.type() === 'error') console.log('CON', m.text())
})
await pg.goto('file://' + process.cwd() + '/index.html')
await pg.evaluate(() => document.fonts.ready)
await pg.waitForTimeout(500)
for (const t of ts) {
  await pg.evaluate((time) => window.render(time), t)
  await pg.waitForTimeout(60)
  await pg.screenshot({ path: `${outdir}/s_${t.toFixed(2)}.png` })
}
await b.close()
