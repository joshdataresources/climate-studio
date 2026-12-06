import { launchBrowser, createReporter, BASE_URL } from './lib/browser.mjs'
import { readFileSync } from 'node:fs'

/**
 * NEX-GDDP-CMIP6 daily data ends in 2100, so the 2095 decade has 6 years. The heat-day
 * scripts divided by 10, so every days-over-100/110°F line fell ~40% at 2095 (Phoenix
 * SSP5-8.5: 163 in 2085, 99 in 2095). The 2095 rows must be averaged over the 6 years
 * that exist and say so, and the dashboard chart must plot those values.
 */
const report = createReporter('2095 heat-day counts use the years that exist')
const temps = JSON.parse(readFileSync(new URL('../apps/climate-studio/src/data/metro_temperature_projections.json', import.meta.url)))
const rows = Object.entries(temps).flatMap(([name, m]) =>
  Object.entries(m.projections || {}).map(([sc, d]) => ({ name, sc, d85: d['2085'], d95: d['2095'] })))
  .filter(r => r.d95)

const unmarked = rows.filter(r => r.d95.day_count_years !== 6).map(r => `${r.name}/${r.sc}`)
report.ok(`every 2095 row records its 6-year window (${rows.length} rows)`, unmarked.length === 0, unmarked.join(', '))

// The old bug's signature: a 2095 count well below 2085 while warming continues.
const cliffs = rows.flatMap(r => ['days_over_100', 'days_over_110'].filter(f =>
  r.d85?.[f] >= 10 && r.d95[f] < 0.85 * r.d85[f]).map(f => `${r.name}/${r.sc} ${f} ${r.d85[f]}->${r.d95[f]}`))
report.ok('no day count falls more than 15% from 2085 to 2095', cliffs.length === 0, cliffs.join(', '))

const browser = await launchBrowser()
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } })
await page.goto(`${BASE_URL}/dashboard`, { waitUntil: 'domcontentloaded' })
await page.locator('button[role="combobox"]').first().waitFor({ timeout: 30000 })
const chart = await page.evaluate(async () => {
  const c = await import('/src/utils/metroChartData.ts')
  const { loadMetroBundle } = await import('/src/utils/metroResolver.ts')
  const out = {}
  for (const key of ['Phoenix', 'Houston']) {
    const b = loadMetroBundle(key)
    for (const sc of ['ssp245', 'ssp585']) {
      const s = c.buildDaysOver100Series(b.temperature, sc, b.wetBulb)
      out[`${key}/${sc}`] = s.find(p => p.year === 2095)?.daysOver100
    }
  }
  return out
})
for (const [k, v] of Object.entries(chart)) {
  const [metro, sc] = k.split('/')
  const want = temps[metro].projections[sc]['2095'].days_over_100
  const prev = temps[metro].projections[sc]['2085'].days_over_100
  report.ok(`${metro} ${sc} chart 2095 = file (${v} = ${want}; 2085 was ${prev})`, v === want)
}
await browser.close()
process.exit(report.finish() ? 0 : 1)
