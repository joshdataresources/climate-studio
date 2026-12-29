import { launchBrowser, createReporter, BASE_URL } from './lib/browser.mjs'

/**
 * /grace-demo must draw real GRACE data or say it failed. It used to swap in a
 * bundled mock file whenever the API call failed, and at the default zoom it asked
 * for an H3 resolution the server rejects, so the mock was all anyone ever saw.
 */
const report = createReporter('GRACE demo shows real data or an error, never a mock')
const browser = await launchBrowser()

// The values that were in the deleted grace-mock-data.json.
const MOCK_TRENDS = [-2.3, -45.8]

const sourceFeatures = page => page.evaluate(async () => {
  const m = window.__graceMap
  const src = m && m.getSource('grace-groundwater')
  if (!src) return null
  const data = await src.getData()
  return data && data.features ? data.features.map(f => ({ properties: f.properties })) : null
})

// (a) Live: the real endpoint answers and its features reach the map.
{
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } })
  const statuses = []
  page.on('response', r => { if (r.url().includes('/api/climate/groundwater')) statuses.push(r.status()) })
  await page.goto(`${BASE_URL}/grace-demo`, { waitUntil: 'domcontentloaded' })
  let features = null
  for (let i = 0; i < 90 && !(features && features.length); i++) {
    await page.waitForTimeout(1000)
    features = await sourceFeatures(page)
  }
  report.ok('groundwater request returned 200', statuses.includes(200), `statuses: ${statuses.join(',') || 'none'}`)
  report.ok('map has GRACE features from the API', !!features && features.length > 0, `features: ${features && features.length}`)
  report.ok('features are viewport hexagons from the API, not the mock aquifer polygons',
    !!features && features.every(f => f.properties.aquifer === 'viewport' && f.properties.hexId))
  const alert = await page.locator('[data-testid="grace-status"][role="alert"]').count()
  report.ok('no error shown when the API works', alert === 0)
  await page.close()
}

// (b) API down: an error is shown and nothing is drawn.
{
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } })
  await page.route('**/api/climate/groundwater**', r => r.abort())
  await page.goto(`${BASE_URL}/grace-demo`, { waitUntil: 'domcontentloaded' })
  const alert = page.locator('[data-testid="grace-status"][role="alert"]')
  await alert.waitFor({ timeout: 30000 }).catch(() => {})
  const text = (await alert.count()) ? await alert.innerText() : ''
  report.ok('error message shown when the API fails', /Could not load GRACE/.test(text), text)
  const features = await sourceFeatures(page)
  report.ok('no data drawn when the API fails', !features || features.length === 0)
  const body = await page.evaluate(() => document.body.innerText)
  report.ok('no mock values on the page', MOCK_TRENDS.every(v => !body.includes(String(v))))
  await page.close()
}

await browser.close()
process.exit(report.finish() ? 0 : 1)
