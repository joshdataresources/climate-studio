import { launchBrowser, createReporter, BASE_URL } from './lib/browser.mjs'

/**
 * Switching between light and dark replaces the whole map style, which drops every layer
 * the app added. They must all come back without turning each one off and on again.
 */
const report = createReporter('Map layers survive a theme switch')
const browser = await launchBrowser()
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } })
await page.goto(`${BASE_URL}/?lat=30.27&lng=-97.74&z=9`, { waitUntil: 'domcontentloaded' })
await page.locator('.layer-card').first().waitFor({ timeout: 30000 })

const LAYERS = {
  'AI Data Centers': 'datacenter-circle',
  Factories: 'factory-circles',
  'Major Dams': 'dams-circles',
  'River Flow Status': 'river-lines',
  'Canals & Aqueducts': 'canal-lines',
  'Sea Level Rise': 'sea-level-rise-layer',
  'Wildfire Hazard': 'wildfire-whp-layer',
  'FEMA Flood Zones': 'fema-flood-layer',
  Aquifers: 'aquifer-fill',
  'Topographic Relief': 'hillshade',
}
const shown = (id, timeout) => page.waitForFunction(id => {
  const m = window.__climateMap
  return m?.getStyle()?.layers.some(l => l.id === id) && m.getLayoutProperty(id, 'visibility') !== 'none'
}, id, { timeout }).then(() => true, () => false)

// Some layers are on from the start, so click only the ones that are off.
for (const [name, id] of Object.entries(LAYERS)) {
  if (await shown(id, 1500)) continue
  await page.locator('.layer-card').filter({ hasText: name }).first().click({ position: { x: 60, y: 12 } })
  report.ok(`${name} can be turned on`, await shown(id, 15000))
}

for (const theme of ['Dark', 'Light']) {
  await page.evaluate(() => { window.__styleReloaded = false; window.__climateMap.once('style.load', () => { window.__styleReloaded = true }) })
  await page.getByText(theme, { exact: true }).click()
  report.ok(`${theme}: the map style reloads`, await page.waitForFunction(() => window.__styleReloaded, null, { timeout: 15000 }).then(() => true, () => false))
  for (const [name, id] of Object.entries(LAYERS)) report.ok(`${theme}: ${name} comes back`, await shown(id, 10000))
}

await browser.close()
process.exit(report.finish() ? 0 : 1)
