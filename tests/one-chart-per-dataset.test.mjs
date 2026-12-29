import { launchBrowser, createReporter, BASE_URL } from './lib/browser.mjs'

/**
 * The Charts page drew the same data several times: two charts of the illustrative
 * aquifer model, a Drought Index computed from the Precipitation chart above it, and
 * three wet-bulb views (an events chart, a risk chart whose bubbles already encode
 * events, and a table column that was all zeros in 2030). One chart per dataset, in
 * the compare view and the single-city view.
 */
const report = createReporter('One chart per dataset on the Charts page')
const browser = await launchBrowser()

async function chartTitles(page) {
  await page.waitForTimeout(2500)
  return page.evaluate(() => [...document.querySelectorAll('.widget-container h4, .widget-container h3')]
    .map(h => h.textContent.trim()))
}

const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } })
await page.goto(`${BASE_URL}/dashboard`, { waitUntil: 'domcontentloaded' })
await page.locator('[data-testid="leaderboard-title"]').waitFor({ timeout: 30000 })
const compare = await chartTitles(page)
const count = (titles, re) => titles.filter(t => re.test(t)).length

for (const [label, titles] of [['compare view', compare]]) {
  report.ok(`${label}: one aquifer chart`, count(titles, /Aquifer/) === 1, titles.filter(t => /Aquifer/.test(t)).join(', '))
  report.ok(`${label}: no Drought Index chart (derived from precipitation)`, count(titles, /Drought Index/) === 0)
  report.ok(`${label}: one wet-bulb chart`, count(titles, /Wet[- ]Bulb/i) === 1, titles.filter(t => /Wet[- ]Bulb/i.test(t)).join(', '))
}
const body = await page.evaluate(() => document.body.innerText)
report.ok('compare table shows peak wet-bulb, not an all-zero events column', /Peak wet-bulb \(SSP5-8\.5\)/.test(body) && !/Wet bulb events/i.test(body))
report.ok('wet-bulb chart says its bubbles are event days', /bubble size = days\/yr over 31°C wet-bulb/.test(body))

// Single-city view: open the Phoenix tab.
await page.locator('.dashboard-tabs-list [role="tab"]').filter({ hasText: 'Phoenix' }).first().click()
const single = await chartTitles(page)
report.ok('single city: no Drought Index chart', count(single, /Drought Index/) === 0)
report.ok('single city: at most one aquifer chart', count(single, /Aquifer/) <= 1, single.filter(t => /Aquifer/.test(t)).join(', '))
report.ok('single city: one wet-bulb chart', count(single, /Wet[- ]Bulb/i) === 1, single.filter(t => /Wet[- ]Bulb/i.test(t)).join(', '))

await browser.close()
process.exit(report.finish() ? 0 : 1)
