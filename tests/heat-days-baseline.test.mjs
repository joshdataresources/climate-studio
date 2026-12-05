import { launchBrowser, createReporter, BASE_URL } from './lib/browser.mjs'
import { readFileSync } from 'node:fs'

/**
 * Only Phoenix had a days-over-100°F baseline. For every other metro the dashboard
 * used the 2025 SSP5-8.5 value, the 95°F count, or 0, and called it the 1995-2014
 * baseline. Baselines are now computed from the CMIP6 historical runs; a metro
 * without one shows "No baseline" and no dashed line.
 */
const report = createReporter('Heat-day baselines are computed or absent')
const temps = JSON.parse(readFileSync(new URL('../apps/climate-studio/src/data/metro_temperature_projections.json', import.meta.url)))
const missing = Object.entries(temps).filter(([, m]) => m.baseline_1995_2014?.days_over_100 == null).map(([k]) => k)
report.ok(`every metro has a computed days-over-100°F baseline (${Object.keys(temps).length} metros)`, missing.length === 0, missing.join(', '))
const unsourced = Object.entries(temps).filter(([, m]) => !/historical/.test(m.heat_days_baseline_source || '')).map(([k]) => k)
report.ok('every heat-day baseline names its historical source', unsourced.length === 0, unsourced.join(', '))

const browser = await launchBrowser()
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } })
await page.goto(`${BASE_URL}/dashboard`, { waitUntil: 'domcontentloaded' })
await page.locator('button[role="combobox"]').first().waitFor({ timeout: 30000 })

// Code path: a record with no baseline yields null, not a substitute.
const r = await page.evaluate(async () => {
  const m = await import('/src/utils/metroChartData.ts')
  const rec = {
    name: 'Test', lat: 0, lon: 0,
    baseline_1995_2014: { avg_annual: 60, avg_summer_max: 80, avg_winter_min: 40 },
    projections: { ssp245: { '2025': { annual_avg: 61, summer_avg: 81, winter_avg: 41, days_over_100: 12, days_over_110: 2 } } },
  }
  const wetBulb = { projections: { '2025': { days_over_100F: 30 } }, baseline_1995_2014: { days_over_95F: 50 } }
  const stats = m.getTemperatureStats(rec, 'ssp245', 2025, wetBulb)
  const series = m.buildDaysOver100Series(rec, 'ssp245', null)
  return { b100: stats?.baseline.days_over_100, b110: stats?.baseline.days_over_110, inc: stats?.daysOver100Increase,
           seriesHasBaseline: series.some(p => 'baseline' in p) }
})
report.ok('no baseline -> days_over_100 baseline is null (not 30, 50 or 0)', r.b100 === null, JSON.stringify(r))
report.ok('no baseline -> days_over_110 baseline is null', r.b110 === null)
report.ok('no baseline -> no increase is computed', r.inc === null)
report.ok('no baseline -> the chart series has no baseline line', r.seriesHasBaseline === false)

// UI: Phoenix's tile caption matches the file.
await page.getByRole('tab', { name: /Phoenix/ }).first().click()
await page.waitForTimeout(1500)
// The metric tile is the parent of its label span (a chart legend also says "Days >100°F").
const caption = await page.evaluate(() => {
  const s = [...document.querySelectorAll('span')].find(el => el.textContent.trim() === 'Days >100°F' && /\d/.test(el.parentElement.innerText))
  return s ? s.parentElement.innerText.replace(/\s+/g, ' ') : ''
})
const pb = temps.Phoenix.baseline_1995_2014.days_over_100
const m = caption.match(/Days >100°F (\d+) (?:\+(\d+) vs baseline|Baseline (\d+))/)
const ok = m && (m[2] != null ? Number(m[1]) - Number(m[2]) === pb : Number(m[3]) === pb)
report.ok(`Phoenix Days >100°F tile is relative to the computed baseline (${pb})`, !!ok, caption)
await browser.close()
process.exit(report.finish() ? 0 : 1)
