import { launchBrowser, createReporter, BASE_URL } from './lib/browser.mjs'
import { readFileSync } from 'node:fs'

/**
 * River flow is an illustrative model (hand-set regional decline rates). The city
 * report, the resilience leaderboard and the metro cards cited USGS, the Bureau of
 * Reclamation, EPA, CMIP6 or "literature-parameterized declines" for it.
 */
const report = createReporter('River-flow citations match the model')
const files = ['utils/cityReport.ts', 'components/dashboard/ResilienceLeaderboard.tsx', 'components/MetroMapCard.tsx', 'components/prototype/MetroPanel.tsx']
for (const f of files) {
  const s = readFileSync(new URL(`../apps/climate-studio/src/${f}`, import.meta.url), 'utf8')
  const bad = s.split('\n').filter(l => /river/i.test(l) && /USGS|Bureau of Reclamation|BuRec|\bEPA\b|literature-parameterized/.test(l) && !/^\s*(\*|\/\/)/.test(l))
  report.ok(`${f}: no river citation to USGS / BuRec / EPA / literature`, bad.length === 0, bad.join(' | ').slice(0, 200))
  report.ok(`${f}: says "illustrative river model"`, /illustrative river model|River flow: an illustrative model/.test(s))
}

const browser = await launchBrowser()
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } })
await page.goto(`${BASE_URL}/dashboard`, { waitUntil: 'domcontentloaded' })
await page.locator('button[role="combobox"]').first().waitFor({ timeout: 30000 })
await page.waitForTimeout(2000)
const body = await page.evaluate(() => document.body.innerText)
report.ok('dashboard shows no USGS/BuRec river citation', !/USGS\/BuRec/.test(body))
await browser.close()
process.exit(report.finish() ? 0 : 1)
