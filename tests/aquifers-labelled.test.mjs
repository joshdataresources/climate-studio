import { launchBrowser, createReporter, BASE_URL } from './lib/browser.mjs'

/**
 * aquifers.json has real USGS boundaries but invented, straight-line volumes. The
 * card said "Source: USGS", the panel said depletion was "observed", and storage was
 * shown in "gal/yr". The panel and card must now say the volumes are a model.
 */
const report = createReporter('Aquifer volumes are labelled as a model')
const browser = await launchBrowser()
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } })

// Western Kansas, inside the High Plains (Ogallala) aquifer.
await page.goto(`${BASE_URL}/?lat=38.5&lng=-101.0&z=6.5&layers=aquifers`, { waitUntil: 'domcontentloaded' })
await page.locator('.layer-card').first().waitFor({ timeout: 30000 })
await page.waitForTimeout(4000)

const box = await page.locator('canvas.maplibregl-canvas, canvas.mapboxgl-canvas').first().boundingBox()
const note = page.locator('[data-testid="aquifer-model-note"]')
for (const [dx, dy] of [[0, 0], [30, 20], [-30, -20], [60, 0]]) {
  if (await note.count()) break
  await page.mouse.click(box.x + box.width / 2 + dx, box.y + box.height / 2 + dy)
  await page.waitForTimeout(1500)
}
report.ok('clicking the map over Kansas opens the aquifer panel', (await note.count()) === 1)

const panel = note.locator('xpath=ancestor::*[contains(., "Modelled volume")][1]')
const panelText = (await panel.count()) ? await panel.innerText() : ''
report.ok('the panel names the High Plains aquifer', /High Plains/.test(panelText), panelText.slice(0, 120))
report.ok('the projection is labelled an illustrative model', /Projection \(illustrative model\)/.test(panelText))
report.ok('volume and baseline are marked as modelled', /Modelled volume/.test(panelText) && /2025 baseline \(modelled\)/.test(panelText))
report.ok('no stored volume is shown in gal/yr', !/gal\/yr/.test(panelText))
report.ok('no claim that depletion was observed or detected', !/observed|detected/i.test(panelText))
report.ok('the note says the volumes are not measured', /not measured storage/.test(await note.innerText()))

// The card's source line (shown with the Sources toggle).
const toggle = page.getByText('Sources', { exact: true }).locator('xpath=following::button[1]')
if (await toggle.count()) await toggle.first().click()
await page.waitForTimeout(500)
const card = page.locator('.layer-card').filter({ hasText: 'Aquifers' }).first()
const cardText = await card.innerText()
report.ok('the card no longer reads just "Source: USGS"', !/Source:\s*USGS\s*$/m.test(cardText), cardText.replace(/\s+/g, ' '))
report.ok('the card says the volumes are an illustrative model', /illustrative depletion model/.test(cardText), cardText.replace(/\s+/g, ' '))

await browser.close()
process.exit(report.finish() ? 0 : 1)
