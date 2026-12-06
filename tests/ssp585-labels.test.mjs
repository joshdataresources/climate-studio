import { launchBrowser, createReporter, BASE_URL } from './lib/browser.mjs'
import { readFileSync } from 'node:fs'

/**
 * The dashboard's wet-bulb figures and peak humidity are SSP5-8.5 whatever scenario
 * is selected (the leaderboard follows the scenario: dashboard-scenario-year.test.mjs), and the compare table turned a missing
 * value into "0" / "0%". Each must say SSP5-8.5, and a missing value must read "—".
 */
const report = createReporter('Dashboard SSP5-8.5 figures say so')
const browser = await launchBrowser()
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } })
await page.goto(`${BASE_URL}/dashboard`, { waitUntil: 'domcontentloaded' })
await page.locator('button[role="combobox"]').first().waitFor({ timeout: 30000 })
await page.waitForTimeout(2500)
const body = await page.evaluate(() => document.body.innerText)

report.ok('compare table: Peak humidity header says SSP5-8.5', /Peak humidity \(SSP5-8\.5\)/.test(body))
report.ok('compare table: Wet bulb events header says SSP5-8.5', /Wet bulb events \(SSP5-8\.5\)/.test(body))
report.ok('no chart is titled plain "Wet Bulb Events"', !/Wet Bulb Events(?! \(SSP5-8\.5\))/.test(body))
const hasScatter = /Wet-Bulb Risk Over Time/.test(body)
report.ok('wet-bulb scatter (if shown) says SSP5-8.5', !hasScatter || /Wet-Bulb Risk Over Time \(SSP5-8\.5\)/.test(body))
const hasBoard = /Resilience leaderboard/.test(body)
report.ok('resilience leaderboard (if shown) names its scenario, SSP5-8.5 by default', !hasBoard || /Resilience leaderboard · \d{4}–\d{4} · SSP5-8\.5/.test(body))

// Code path: a missing value is "—", not 0.
const src = readFileSync(new URL('../apps/climate-studio/src/components/dashboard/LocationCompareView.tsx', import.meta.url), 'utf8')
report.ok('compare view has no "?? 0" for humidity or wet-bulb events', !/peak_humidity \?\? 0|wet_bulb_events \?\? 0/.test(src))
await browser.close()
process.exit(report.finish() ? 0 : 1)
