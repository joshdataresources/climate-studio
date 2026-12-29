import { launchBrowser, createReporter, BASE_URL } from './lib/browser.mjs'

/**
 * While Earth Engine was answering, the Precipitation chart drew empty axes with an
 * invented 0-11 scale (and was missing from the single-city view), and after a scenario
 * change it kept the old scenario's lines. It must say it is loading, offer a retry when
 * the request fails, and never draw an axis without data. Also, the 88°F danger-line
 * label sat under the largest late-century bubbles of the wet-bulb chart.
 * Responses are the live API's: requests are only held back or dropped, never faked.
 */
const report = createReporter('Precipitation loading/error states and the danger-line label')
const browser = await launchBrowser()
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })

let mode = 'hold', held = []
const release = async () => { mode = 'pass'; const h = held; held = []; await Promise.all(h.map(r => r.continue().catch(() => {}))) }
await page.route('**/precipitation-drought/trajectory**', r =>
  mode === 'hold' ? void held.push(r) : mode === 'drop' ? r.abort() : r.continue())

const card = page.locator('.widget-container').filter({ has: page.locator('h4', { hasText: /^Precipitation$/ }) })
const status = card.locator('[data-testid="chart-status"]')
const axes = () => card.locator('svg[data-y-min]').count()
const circles = () => card.locator('svg[data-y-min] circle').count()
const loaded = () => status.waitFor({ state: 'detached', timeout: 120000 })

await page.goto(`${BASE_URL}/dashboard`, { waitUntil: 'domcontentloaded' })
await status.waitFor({ timeout: 30000 })
report.ok('compare view says precipitation is loading', /Loading precipitation/.test(await status.innerText()))
report.ok('no axes are drawn before there is data', await axes() === 0)
await release(); await loaded()
report.ok('the chart appears once the data arrives', await axes() === 1 && await circles() >= 8, `${await circles()} points`)

// Danger-line label: no bubble may cover it.
for (const width of [1440, 1100]) {
  await page.setViewportSize({ width, height: 1000 })
  await page.waitForTimeout(400)
  const covered = await page.evaluate(() => {
    const t = document.querySelector('[data-testid="reference-label"]'), b = t.getBoundingClientRect()
    return [...t.closest('svg').querySelectorAll('circle:not([fill="transparent"])')].filter(c => {
      const r = c.getBoundingClientRect(), cx = r.x + r.width / 2, cy = r.y + r.height / 2
      const dx = cx - Math.max(b.left, Math.min(cx, b.right)), dy = cy - Math.max(b.top, Math.min(cy, b.bottom))
      return Math.hypot(dx, dy) < r.width / 2
    }).length
  })
  report.ok(`danger-line label is clear of every bubble at ${width}px`, covered === 0, `${covered} covering`)
}
await page.setViewportSize({ width: 1440, height: 1000 })

// Changing scenario must not leave the old scenario's lines up.
mode = 'hold'
await page.locator('button[role="combobox"]').filter({ hasText: /SSP5-8\.5/ }).first().click()
await page.getByRole('option', { name: /SSP2-4\.5/ }).click()
await status.waitFor({ timeout: 10000 })
report.ok('a scenario change clears the old lines while loading', await circles() === 0)

// A failed request says so and can be retried.
mode = 'drop'; await Promise.all(held.splice(0).map(r => r.abort().catch(() => {})))
await card.getByRole('button', { name: 'Try again' }).waitFor({ timeout: 10000 })
report.ok('a failed request says so, without axes', /could not be loaded/.test(await status.innerText()) && await axes() === 0)
mode = 'pass'; await card.getByRole('button', { name: 'Try again' }).click(); await loaded()
report.ok('"Try again" loads the data', await circles() >= 8)

// Single-city view: the card is there while loading.
mode = 'hold'
await page.locator('.dashboard-tabs-list [role="tab"]').filter({ hasText: 'Phoenix' }).first().click()
await status.waitFor({ timeout: 10000 })
report.ok('single-city view says precipitation is loading', /Loading precipitation/.test(await status.innerText()) && await axes() === 0)
await release(); await loaded()
report.ok('single-city chart appears once the data arrives', await circles() >= 8)

await browser.close()
process.exit(report.finish() ? 0 : 1)
