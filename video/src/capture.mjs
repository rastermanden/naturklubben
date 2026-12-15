import { chromium } from 'playwright-core'
import fs from 'fs'

const [, , a, b, outdir] = process.argv
const A = +a
const B = +b
if (!outdir || Number.isNaN(A) || Number.isNaN(B)) {
  console.error('brug: node capture.mjs <fraFrame> <tilFrame> <mappe>')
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

fs.mkdirSync(outdir, { recursive: true })
const br = await chromium.launch({
  executablePath: chrome,
  args: ['--no-sandbox', '--font-render-hinting=none'],
})
const pg = await br.newPage({ viewport: { width: 1920, height: 1080 } })
pg.on('pageerror', (e) => console.log('ERR', e.message))
await pg.goto('file://' + process.cwd() + '/index.html')
await pg.evaluate(() => document.fonts.ready)
await pg.evaluate(() =>
  Promise.all(
    [
      'img/hook.jpg',
      'img/g1.jpg',
      'img/g2.jpg',
      'img/g3.jpg',
      'img/g4.jpg',
      'img/g5.jpg',
      'img/cans.jpg',
      'img/melt.jpg',
      'img/pour.jpg',
      'img/hammer.jpg',
      'img/golf1.jpg',
      'img/golf2.jpg',
      'bral/img/coin-front.png',
      'bral/img/coin-back.png',
    ].map(
      (n) =>
        new Promise((r) => {
          const i = new Image()
          i.onload = () => {
            i.decode().then(r, r)
          }
          i.onerror = r
          i.src = n
        }),
    ),
  ),
)
await pg.waitForTimeout(600)
for (let i = A; i < B; i++) {
  const t = i / 24 + 0.002
  await pg.evaluate((time) => window.render(time), t)
  await pg.screenshot({
    path: outdir + '/f_' + String(i).padStart(4, '0') + '.jpg',
    type: 'jpeg',
    quality: 94,
  })
}
await br.close()
