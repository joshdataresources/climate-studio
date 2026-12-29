import { launchBrowser, createReporter, BASE_URL } from './lib/browser.mjs'

/**
 * The Days Over 100°F axis ran to -12 (10% padding below a zero count), count and
 * share charts started well above zero (aquifer storage at 80.8%), and the resilience
 * trajectory plotted the top 5 metros on a fitted 64.6-75.2 axis instead of the
 * compared cities. Counts, shares and amounts start at 0, no axis of non-negative data
 * goes below 0, and the trajectory shows the compared cities on the report's scale.
 */
const report = createReporter('Dashboard axes are honest')
const browser = await launchBrowser()
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } })
await page.goto(`${BASE_URL}/dashboard`, { waitUntil: 'domcontentloaded' })
await page.locator('[data-testid="leaderboard-title"]').waitFor({ timeout: 30000 })
await page.waitForTimeout(2500)
// Precipitation draws its axis only once Earth Engine has answered.
await page.locator('[data-testid="chart-status"]').waitFor({ state: 'detached', timeout: 120000 })

const charts = await page.evaluate(() => {
  const out = {}
  for (const svg of document.querySelectorAll('svg[data-y-min]')) {
    const box = svg.closest('.widget-container')
    const title = box?.querySelector('h4, h3')?.textContent?.trim()
    if (title) out[title] = { min: Number(svg.dataset.yMin), max: Number(svg.dataset.yMax), text: box.innerText }
  }
  return out
})
const names = Object.keys(charts)
report.ok(`charts expose their axis (${names.length} found)`, names.length >= 6, names.join(' | '))

const negative = names.filter(n => charts[n].min < 0 && !/Anomaly/.test(n)).map(n => `${n} ${charts[n].min}`)
report.ok('no count or temperature axis goes below 0', negative.length === 0, negative.join(', '))

const zeroBased = ['Temperature Anomaly', 'Days Over 100°F', 'Precipitation', 'Aquifer Storage']
for (const t of zeroBased) {
  if (!charts[t]) { report.ok(`${t} is on the page`, false, 'not found'); continue }
  report.ok(`${t} axis starts at 0 (${charts[t].min})`, charts[t].min === 0)
}

const traj = charts['Composite resilience trajectory']
const domain = await page.evaluate(async () => {
  const r = await import('/src/utils/resilienceScore.ts')
  return r.trajectoryDomain(r.DEFAULT_WEIGHTS)
})
report.ok(`trajectory uses the report's fixed scale ${domain.join('–')}`, traj && traj.min === domain[0] && traj.max === domain[1], traj && `${traj.min}–${traj.max}`)
const tabs = await page.evaluate(() => [...document.querySelectorAll('.dashboard-tabs-list [role="tab"]')].map(t => t.textContent.trim()).filter(t => t && t !== 'Compare'))
const missing = tabs.filter(c => !new RegExp(c.split(',')[0]).test(traj?.text || ''))
report.ok(`trajectory plots the compared cities (${tabs.join(', ')})`, tabs.length > 0 && missing.length === 0, missing.join(', '))
report.ok('trajectory says it shows the compared metros', /Compared metros/.test(traj?.text || ''))

await browser.close()
process.exit(report.finish() ? 0 : 1)
