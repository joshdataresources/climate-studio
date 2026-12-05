import { launchBrowser, createReporter, BASE_URL } from './lib/browser.mjs'
import { readFileSync } from 'node:fs'

/**
 * River Flow Status colours come from a hand-built model
 * (scripts/fetch-river-flow-projections.py, REGIONAL_DECLINE_RATES), yet the layer
 * was labelled "Live River Flow (USGS), real-time", its card said "Natural Earth /
 * USGS", and the projection file said CMIP6. It must now say what it is.
 */
const report = createReporter('River Flow layer is labelled as a model')
const browser = await launchBrowser()
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } })
const streamflow = []
page.on('request', r => { if (r.url().includes('/api/usgs/streamflow')) streamflow.push(r.url()) })

await page.goto(`${BASE_URL}/?layers=river_flow_status`, { waitUntil: 'domcontentloaded' })
await page.locator('.layer-card').first().waitFor({ timeout: 30000 })
await page.waitForTimeout(2500)

const card = page.locator('.layer-card').filter({ hasText: 'River Flow Status' }).first()
report.ok('River Flow card is present', (await card.count()) === 1)
report.ok('River Flow card is active from the URL', await card.evaluate(el => el.classList.contains('active')))

const caveat = page.locator('[data-testid="river-flow-caveat"]').first()
const caveatShown = (await caveat.count()) > 0 && await caveat.isVisible()
report.ok('the model caveat is shown with the legend', caveatShown)
const caveatText = caveatShown ? await caveat.innerText() : ''
report.ok('the caveat names the method', /hand-set regional decline rates/.test(caveatText) && /not stream-gauge/.test(caveatText), caveatText)

const body = await page.evaluate(() => document.body.innerText)
const riverText = body.split('\n').filter(l => /river|flow/i.test(l)).join(' | ')
report.ok('no river text claims "Live", "real-time" or CMIP6', !/\bLive\b|real-time|CMIP6/i.test(riverText), riverText.slice(0, 300))
report.ok('no request to the unserved /api/usgs/streamflow', streamflow.length === 0, streamflow[0] || '')

const data = 'apps/climate-studio/src/data/'
for (const f of ['rivers-with-projections.json', 'enhanced-water-infrastructure.json', 'river-flow-projections.json']) {
  const meta = JSON.stringify(JSON.parse(readFileSync(new URL(`../${data}${f}`, import.meta.url))).metadata || {})
  report.ok(`${f} metadata does not claim CMIP6 as its source`, !/"source":"CMIP6|"projection_source":"CMIP6/.test(meta))
}

await browser.close()
process.exit(report.finish() ? 0 : 1)
