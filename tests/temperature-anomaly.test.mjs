import { launchBrowser, createReporter, BASE_URL, BACKEND_URL } from './lib/browser.mjs'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

/**
 * The Future Temperature Anomaly layer subtracted a fixed 14.5 °C (a global mean)
 * from local mean daily maximum temperature. For 2050 SSP2-4.5 that read Phoenix at
 * +18.6 °C and Duluth at +0.0 °C. It must be a per-pixel change against the same
 * model's 1995-2014 historical run.
 */
const report = createReporter('Temperature anomaly is a real anomaly')

// Same interpreter order as scripts/dev.sh, so this runs where the backend's packages are.
const python = ['python3.12', 'python3', 'python'].find(p => {
  try { execFileSync(p, ['--version'], { stdio: 'ignore' }); return true } catch { return false }
})
if (!python) throw new Error('No python found on PATH')

const raw = execFileSync(python, ['qgis-processing/sample_temperature_anomaly.py', '2050', 'ssp245'],
  { cwd: new URL('..', import.meta.url).pathname, encoding: 'utf8', timeout: 240000 })
const sample = JSON.parse(raw.trim().split('\n').pop())
for (const city of ['Phoenix', 'Duluth']) {
  report.ok(`${city} 2050 SSP2-4.5 anomaly is between 0 and 5 °C (${sample[city]})`,
    typeof sample[city] === 'number' && sample[city] > 0 && sample[city] < 5)
}

const src = ['nasa_ee_climate.py', 'microclimate_downscaling.py']
  .map(f => readFileSync(new URL(`../qgis-processing/services/${f}`, import.meta.url), 'utf8')).join('\n')
report.ok('no service subtracts a constant baseline temperature', !/BASELINE_TEMP_C/.test(src))

for (const zoom of [6, 12]) {
  const q = new URLSearchParams({ north: 41, south: 40, east: -73, west: -74, year: 2050, scenario: 'rcp45', mode: 'anomaly', zoom })
  const res = await fetch(`${BACKEND_URL}/api/climate/temperature-projection/tiles?${q}`)
  const body = await res.json()
  report.ok(`tile metadata at zoom ${zoom} names the 1995-2014 baseline`, /1995-2014/.test(body?.metadata?.baseline || ''), JSON.stringify(body?.metadata))
}

const browser = await launchBrowser()
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } })
await page.goto(`${BASE_URL}/?layers=temperature_projection&year=2050`, { waitUntil: 'domcontentloaded' })
await page.locator('.layer-card').first().waitFor({ timeout: 30000 })
const legend = page.locator('[data-testid="temperature-legend"]').first()
await legend.waitFor({ timeout: 20000 }).catch(() => {})
const text = (await legend.count()) ? await legend.innerText() : ''
report.ok('the legend names the 1995-2014 baseline', /1995–2014/.test(text), text.replace(/\s+/g, ' '))
report.ok('the legend scale matches the anomaly tiles (0-8 °C)', /0°/.test(text) && /8°C\+/.test(text))
await browser.close()
process.exit(report.finish() ? 0 : 1)
