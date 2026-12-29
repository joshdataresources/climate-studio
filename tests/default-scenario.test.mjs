import { launchBrowser, createReporter, BASE_URL } from './lib/browser.mjs'

/**
 * The app opened on RCP 4.5 / SSP2-4.5 while the leaderboard, trajectory, wet-bulb and
 * report use SSP5-8.5 only. The default is now the high-emissions scenario on both the
 * map and the dashboard; a scenario in the URL still wins.
 */
const report = createReporter('Default scenario is SSP5-8.5 (RCP 8.5)')
const browser = await launchBrowser()

async function scenarioShown(path) {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } })
  await page.goto(`${BASE_URL}${path}`, { waitUntil: 'domcontentloaded' })
  const handle = await page.waitForFunction(() =>
    [...document.querySelectorAll('button[role="combobox"]')].map(e => e.innerText.trim()).find(t => /RCP|SSP/.test(t)),
    null, { timeout: 30000 })
  const text = await handle.jsonValue()
  await page.close()
  return text
}

const map = await scenarioShown('/')
report.ok(`map opens on RCP 8.5 (${map})`, /8\.5/.test(map))
const dash = await scenarioShown('/dashboard')
report.ok(`dashboard opens on SSP5-8.5 / RCP 8.5 (${dash})`, /8\.5/.test(dash))
const linked = await scenarioShown('/?scenario=rcp45')
report.ok(`a shared link's scenario still wins (${linked})`, /4\.5/.test(linked))

await browser.close()
process.exit(report.finish() ? 0 : 1)
