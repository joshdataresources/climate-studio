import { launchBrowser, createReporter, BASE_URL } from './lib/browser.mjs'

/**
 * The Wet Bulb layer drew 25-156 km circles sized from invented event thresholds
 * times a population factor, which reads as a geographic extent the data does not
 * have, and offered a scenario control although the data is SSP5-8.5 only.
 */
const report = createReporter('Wet Bulb layer shows no invented extent or scenario')
const browser = await launchBrowser()
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } })

await page.goto(`${BASE_URL}/?layers=wet_bulb&year=2065`, { waitUntil: 'domcontentloaded' })
await page.locator('.layer-card').first().waitFor({ timeout: 30000 })
await page.waitForFunction(() => window.__climateMap && window.__climateMap.getLayer('wet-bulb-layer'), null, { timeout: 30000 })

const layer = await page.evaluate(() => {
  const m = window.__climateMap
  const l = m.getLayer('wet-bulb-layer')
  return { type: l.type, radius: m.getPaintProperty('wet-bulb-layer', 'circle-radius') }
})
report.ok('the layer draws markers, not km-sized polygons', layer.type === 'circle', layer.type)
report.ok('marker radius is a constant', typeof layer.radius === 'number', JSON.stringify(layer.radius))

const feats = await page.evaluate(async () => {
  const d = await window.__climateMap.getSource('wet-bulb-danger-zones').getData()
  return d.features.map(f => ({ t: f.geometry.type, r: f.properties.radius_km }))
})
report.ok('features are points with no radius_km', feats.length > 0 && feats.every(f => f.t === 'Point' && f.r === undefined), `${feats.length} features`)

const note = page.locator('[data-testid="wet-bulb-legend-note"]').first()
const noteText = (await note.count()) ? await note.innerText() : ''
report.ok('the legend states SSP5-8.5', /SSP5-8\.5/.test(noteText), noteText)

const card = page.locator('.layer-card').filter({ hasText: 'Wet Bulb' }).first()
const toggle = page.getByText('Sources', { exact: true }).locator('xpath=following::button[1]')
if (await toggle.count()) await toggle.first().click()
await page.waitForTimeout(400)
report.ok('the card states SSP5-8.5', /SSP5-8\.5/.test(await card.innerText()))

const panel = page.locator('.feature-card').filter({ hasText: 'Wet Bulb Temperature' }).first()
const panelHasScenario = (await panel.count()) ? (await panel.locator('button[role="combobox"]').count()) > 0 : false
report.ok('the layer panel offers no scenario selector', !panelHasScenario)

await browser.close()
process.exit(report.finish() ? 0 : 1)
