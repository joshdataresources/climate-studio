import { launchBrowser, createReporter, BASE_URL } from './lib/browser.mjs'
import { readFileSync } from 'node:fs'

/**
 * Duluth's temperatures were a latitude-bucket estimate (generate_temp_estimates.py)
 * with perfectly linear projections, stamped models_used: 4, and no heat-day fields.
 * regenerate_metro_temps.py never reached it because Duluth is not in
 * megaregion-data.json. It is now regenerated from CMIP6 like every other metro.
 */
const report = createReporter('Duluth temperatures come from CMIP6, not an estimate')
const temps = JSON.parse(readFileSync(new URL('../apps/climate-studio/src/data/metro_temperature_projections.json', import.meta.url)))
const d = temps.Duluth

for (const sc of ['ssp245', 'ssp585']) {
  const rows = Object.entries(d.projections[sc]).sort(([a], [b]) => a - b).map(([, v]) => v)
  const steps = rows.slice(1).map((r, i) => +(r.annual_avg - rows[i].annual_avg).toFixed(2))
  report.ok(`${sc}: decade-to-decade changes are not all equal`, new Set(steps).size > 1, steps.join(', '))
  report.ok(`${sc}: every decade has heat-day and seasonal fields`,
    rows.every(r => ['days_over_100', 'days_over_110', 'summer_avg', 'winter_avg'].every(k => typeof r[k] === 'number')))
  report.ok(`${sc}: models_used is 4 for every decade`, rows.every(r => r.models_used === 4))
}
report.ok('baseline has computed heat-day fields', typeof d.baseline_1995_2014.days_over_100 === 'number' && /historical/.test(d.heat_days_baseline_source || ''))
report.ok('baseline is no longer the latitude bucket (75/20/48)',
  !(d.baseline_1995_2014.avg_summer_max === 75 && d.baseline_1995_2014.avg_winter_min === 20 && d.baseline_1995_2014.avg_annual === 48),
  JSON.stringify(d.baseline_1995_2014))

// UI: add Duluth on the dashboard and read its Annual avg tile.
const browser = await launchBrowser()
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } })
await page.goto(`${BASE_URL}/dashboard`, { waitUntil: 'domcontentloaded' })
const input = page.getByPlaceholder(/Filter \d+ metros/)
await input.waitFor({ timeout: 30000 })
await input.fill('Duluth')
await page.getByRole('option', { name: /Duluth/ }).first().click()
await page.getByRole('tab', { name: /Duluth/ }).first().click()
await page.waitForTimeout(1500)
const header = await page.locator('h2', { hasText: 'Duluth' }).locator('xpath=..').innerText()
const year = Number((header.match(/· (\d{4}) ·/) || [])[1])
const scenario = /SSP5-8\.5/.test(header) ? 'ssp585' : 'ssp245'
const tile = await page.evaluate(() => {
  const s = [...document.querySelectorAll('span')].find(el => el.textContent.trim() === 'Annual avg')
  return s ? s.parentElement.innerText.replace(/\s+/g, ' ') : ''
})
const decades = Object.keys(d.projections[scenario]).map(Number)
const nearest = decades.reduce((a, b) => (Math.abs(b - year) < Math.abs(a - year) ? b : a))
const want = d.projections[scenario][String(nearest)].annual_avg.toFixed(1)
const base = d.baseline_1995_2014.avg_annual.toFixed(1)
report.ok(`dashboard Annual avg for ${year} ${scenario} shows ${want}°F, baseline ${base}°F`,
  tile.includes(`${want}°F`) && tile.includes(`Baseline ${base}°F`), tile)

await browser.close()
process.exit(report.finish() ? 0 : 1)
