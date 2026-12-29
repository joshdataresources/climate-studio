import { launchBrowser, createReporter, BASE_URL } from './lib/browser.mjs'

/**
 * The Climate Projections widget printed the raw interpolated float (for example
 * "~1.2000000000000002ft") and did not say what its anomaly and rise are measured
 * from. It must round to 0.1 ft and name both baselines.
 */
const report = createReporter('Sea-level display is rounded and its baselines are named')
const browser = await launchBrowser()
const bad = []
let baselinesNamed = true
for (const scenario of ['rcp26', 'rcp45', 'rcp85']) {
  for (let year = 2025; year <= 2100; year += 5) {
    const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } })
    await page.goto(`${BASE_URL}/?year=${year}&scenario=${scenario}`, { waitUntil: 'domcontentloaded' })
    await page.locator('.layer-card').first().waitFor({ timeout: 30000 })
    const body = await page.evaluate(() => document.body.innerText)
    const shown = (body.match(/~([\d.]+)ft/) || [])[1]
    if (!shown || !/^\d+\.\d$/.test(shown)) bad.push(`${scenario} ${year}: ${shown}`)
    if (!/vs 1850–1900/.test(body) || !/Sea level vs 2000/.test(body)) baselinesNamed = false
    await page.close()
  }
}
report.ok('sea-level rise shows exactly one decimal for every scenario and year (48 cases)', bad.length === 0, bad.join(', '))
report.ok('the widget names both baselines (sea level vs 2000, temperature vs 1850–1900)', baselinesNamed)
await browser.close()
process.exit(report.finish() ? 0 : 1)
