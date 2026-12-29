import { launchBrowser, createReporter, BASE_URL } from './lib/browser.mjs'
import { readFileSync } from 'node:fs'

/**
 * expanded_wet_bulb_projections.json carried hand-entered 1995-2014 baselines for the
 * 34 original metros (Miami 52 days over 95°F against 9 in 2025), which made the
 * metro card print deltas like "-43 vs 1995". Every baseline must now come from the
 * CMIP6 historical runs, and the card's delta must be the file's own arithmetic.
 */
const report = createReporter('Wet-bulb 1995-2014 baselines are computed, not hand-entered')
const wb = JSON.parse(readFileSync(new URL('../apps/climate-studio/src/data/expanded_wet_bulb_projections.json', import.meta.url)))
const metros = Object.entries(wb)

const unsourced = metros.filter(([, m]) => !/historical/.test(m.baseline_source || '')).map(([k]) => k)
report.ok(`every metro's baseline names its historical source (${metros.length} metros)`, unsourced.length === 0, unsourced.join(', '))
const nonNumeric = metros.filter(([, m]) => Object.values(m.baseline_1995_2014 || {}).some(v => typeof v !== 'number')).map(([k]) => k)
report.ok('baseline blocks hold numbers only', nonNumeric.length === 0, nonNumeric.join(', '))
report.ok('Miami no longer carries the hand-entered 52', wb.Miami.baseline_1995_2014.days_over_95F !== 52, String(wb.Miami.baseline_1995_2014.days_over_95F))

// A 1995-2014 baseline far above the 2025 projection is the signature of the old values.
const implausible = metros.filter(([, m]) => {
  const b = m.baseline_1995_2014?.days_over_95F, p = m.projections?.['2025']?.days_over_95F
  return b != null && p != null && b - p > 25
}).map(([k, m]) => `${k} ${m.baseline_1995_2014.days_over_95F}->${m.projections['2025'].days_over_95F}`)
report.ok('no baseline exceeds its 2025 value by more than 25 days', implausible.length === 0, implausible.join(', '))

// The card: Miami's Heat row shows (2025 value - baseline).
const browser = await launchBrowser()
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } })
await page.goto(`${BASE_URL}/?lat=25.76&lng=-80.19&z=7&layers=metro_weather&year=2025`, { waitUntil: 'domcontentloaded' })
await page.locator('.layer-card').first().waitFor({ timeout: 30000 })
const header = page.locator('[role="button"]').filter({ hasText: /^\d+Miami/ }).first()
await header.waitFor({ timeout: 20000 })
await header.click()
const card = header.locator('xpath=..')
await card.getByText(/^Heat ·/).first().click()
await page.waitForTimeout(500)
const text = await card.innerText()
const p = wb.Miami.projections['2025'].days_over_95F, b = wb.Miami.baseline_1995_2014.days_over_95F
const expected = p - b
const shown = (text.match(/\(([+-]?\d+) vs 1995–2014\)/) || [])[1]
report.ok(`Miami card delta equals file values (${p} - ${b} = ${expected})`,
  expected === 0 ? shown === undefined : Number(shown) === expected, `shown: ${shown ?? 'none'}`)
await browser.close()
process.exit(report.finish() ? 0 : 1)
