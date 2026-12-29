import { launchBrowser, createReporter, BASE_URL } from './lib/browser.mjs'
import { readFileSync } from 'node:fs'

/**
 * baseline_1995_2014.summer_avg / winter_avg were latitude buckets written by
 * generate_temp_estimates.py (75/35, 85/55, 68/28) and never overwritten. That gave
 * San Francisco a winter warming of about +20 °F and Los Angeles a summer cooling of
 * -11.5 °F. They are now JJA/DJF means from the CMIP6 historical runs.
 */
const report = createReporter('Seasonal baselines come from the historical runs')
const temps = JSON.parse(readFileSync(new URL('../apps/climate-studio/src/data/metro_temperature_projections.json', import.meta.url)))
const entries = Object.entries(temps)

const pairs = new Map()
for (const [k, m] of entries) {
  const b = m.baseline_1995_2014 || {}
  const key = `${b.summer_avg}/${b.winter_avg}`
  pairs.set(key, [...(pairs.get(key) || []), k])
}
const shared = [...pairs].filter(([, ks]) => ks.length > 1).map(([p, ks]) => `${p}: ${ks.length}`)
report.ok('no two metros share a (summer, winter) baseline pair', shared.length === 0, shared.join('; '))
const missing = entries.filter(([, m]) => typeof m.baseline_1995_2014?.summer_avg !== 'number' || typeof m.baseline_1995_2014?.winter_avg !== 'number').map(([k]) => k)
report.ok(`every metro has a summer and winter baseline (${entries.length} metros)`, missing.length === 0, missing.join(', '))
const unsourced = entries.filter(([, m]) => !/historical/.test(m.seasonal_baseline_source || '')).map(([k]) => k)
report.ok('every seasonal baseline names its historical source', unsourced.length === 0, unsourced.join(', '))

const sf = temps['San Francisco']
const winterDelta = sf.projections.ssp245['2055'].winter_avg - sf.baseline_1995_2014.winter_avg
const summerDeltaLA = temps['Los Angeles'].projections.ssp245['2055'].summer_avg - temps['Los Angeles'].baseline_1995_2014.summer_avg
report.ok(`San Francisco 2055 SSP2-4.5 winter change is under 8 °F (${winterDelta.toFixed(1)})`, Math.abs(winterDelta) < 8)
report.ok(`Los Angeles 2055 SSP2-4.5 summer change is not negative (${summerDeltaLA.toFixed(1)})`, summerDeltaLA >= 0)

// The dashboard's Winter Δ tile for San Francisco is the file's arithmetic.
const browser = await launchBrowser()
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } })
await page.goto(`${BASE_URL}/dashboard`, { waitUntil: 'domcontentloaded' })
const input = page.getByPlaceholder(/Filter \d+ metros/)
await input.waitFor({ timeout: 30000 })
await input.fill('San Francisco')
await page.getByRole('option', { name: /San Francisco/ }).first().click()
await page.getByRole('tab', { name: /San Francisco/ }).first().click()
await page.waitForTimeout(1500)
const header = await page.locator('h2', { hasText: 'San Francisco' }).locator('xpath=..').innerText()
const year = Number((header.match(/· (\d{4}) ·/) || [])[1])
const tile = await page.evaluate(() => {
  const s = [...document.querySelectorAll('span')].find(el => el.textContent.trim() === 'Winter Δ')
  return s ? s.parentElement.innerText.replace(/\s+/g, ' ') : ''
})
// The dashboard opens on SSP5-8.5 (see default-scenario.test.mjs).
const decades = Object.keys(sf.projections.ssp585).map(Number)
const nearest = decades.reduce((a, b) => (Math.abs(b - year) < Math.abs(a - year) ? b : a))
const want = sf.projections.ssp585[String(nearest)].winter_avg - sf.baseline_1995_2014.winter_avg
const shown = Number((tile.match(/([+-]?\d+\.\d)°F/) || [])[1])
report.ok(`San Francisco Winter Δ tile for ${year} matches the file (${want.toFixed(1)} °F)`, Math.abs(shown - want) < 0.06, tile)
await browser.close()
process.exit(report.finish() ? 0 : 1)
