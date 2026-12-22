import { chromium } from 'playwright'
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
  await page.goto((process.env.SITE_URL || 'http://127.0.0.1:4362/after-midnight/') + '?t=4660')
  await page.locator('#city[width="1440"]').waitFor()
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: 'public/preview.jpg', quality: 90 })
  await page.addStyleTag({
    content: 'body > :not(#map){visibility:hidden!important} #map::before { display:none }',
  })
  await page.screenshot({ path: 'public/prague-wide.jpg', quality: 67 })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.locator('#city[width="390"]').waitFor()
  await page.screenshot({ path: 'public/prague-small.jpg', quality: 74 })
} finally {
  await browser.close()
}
