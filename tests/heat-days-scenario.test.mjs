import { launchBrowser, createReporter, BASE_URL } from './lib/browser.mjs'
import { readFileSync } from 'node:fs'

/**
 * The Days >100°F chart preferred the wet-bulb file, which is SSP5-8.5 only, so under
 * SSP2-4.5 it plotted SSP5-8.5 counts (Houston 2055: 44) beside a tile showing the
 * selected scenario (30). The tile also switched to the SSP5-8.5 count whenever the
 * scenario's own value was 0.
 */
const report = createReporter('Days >100°F follow the selected scenario')
const temps = JSON.parse(readFileSync(new URL('../apps/climate-studio/src/data/metro_temperature_projections.json', import.meta.url)))
const browser = await launchBrowser()
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } })
await page.goto(`${BASE_URL}/dashboard`, { waitUntil: 'domcontentloaded' })
await page.locator('button[role="combobox"]').first().waitFor({ timeout: 30000 })

const r = await page.evaluate(async () => {
  const c = await import('/src/utils/metroChartData.ts')
  const { loadMetroBundle } = await import('/src/utils/metroResolver.ts')
  const out = {}
  for (const key of ['Houston', 'Seattle']) {
    const b = loadMetroBundle(key)
    for (const sc of ['ssp245', 'ssp585']) {
      const single = c.buildDaysOver100Series(b.temperature, sc, b.wetBulb).find(p => p.year === 2055)
      const m = c.buildMultiCityDaysOver100Series([{ metroKey: key, metroName: key, temperature: b.temperature, wetBulb: b.wetBulb }], sc)
      const row = m.data.find(p => p.year === 2055)
      const tile = c.getTemperatureStats(b.temperature, sc, 2055, b.wetBulb)?.current.days_over_100
      out[`${key}/${sc}`] = { single: single?.daysOver100, multi: row ? row[m.series[0].key] : undefined, tile }
    }
  }
  return out
})
for (const [k, v] of Object.entries(r)) {
  const [metro, sc] = k.split('/')
  const want = temps[metro].projections[sc]['2055'].days_over_100
  report.ok(`${metro} 2055 ${sc}: chart ${v.single}, compare chart ${v.multi}, tile ${v.tile}, file ${want}`,
    v.single === want && v.tile === want && v.multi === want)
}
await browser.close()
process.exit(report.finish() ? 0 : 1)
