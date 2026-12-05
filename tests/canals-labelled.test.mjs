import { launchBrowser, createReporter, BASE_URL } from './lib/browser.mjs'

/**
 * Canal risk colours come from the illustrative river model, yet the card said
 * "Source: USBR / MWD", the legend's colours did not match the map, and a canal with
 * no projection was drawn as 100% flow and low risk.
 */
const report = createReporter('Canals & Aqueducts is labelled as the river model')
const browser = await launchBrowser()
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } })
await page.goto(`${BASE_URL}/?layers=canals_aqueducts&year=2065`, { waitUntil: 'domcontentloaded' })
await page.locator('.layer-card').first().waitFor({ timeout: 30000 })
await page.waitForFunction(() => window.__climateMap && window.__climateMap.getLayer('canal-lines'), null, { timeout: 30000 })
await page.waitForTimeout(1500)

const r = await page.evaluate(async () => {
  const m = window.__climateMap
  const d = await m.getSource('canals').getData()
  const feats = d.features.map(f => ({ risk: f.properties._risk_level, pct: f.properties._flow_percentage, hasProj: !!f.properties.flow_projections }))
  return { feats, color: m.getPaintProperty('canal-lines', 'line-color') }
})
const noProj = r.feats.filter(f => !f.hasProj)
report.ok(`canals without a projection are 'unknown', not low risk (${noProj.length} of ${r.feats.length})`,
  noProj.every(f => f.risk === 'unknown' && f.pct === null))
report.ok('no canal is given an assumed 100% flow', r.feats.every(f => f.pct === null || f.hasProj))
report.ok('unknown canals are drawn grey', JSON.stringify(r.color).includes('#94a3b8'), JSON.stringify(r.color))

const caveat = page.locator('[data-testid="canal-caveat"]').first()
const caveatText = (await caveat.count()) ? await caveat.innerText() : ''
report.ok('the legend says it is an illustrative model', /Illustrative model/.test(caveatText), caveatText)
const legend = caveat.locator('xpath=..')
const legendText = (await legend.count()) ? await legend.innerText() : ''
report.ok('the legend names the grey "no projection" class', /No projection/.test(legendText))

const toggle = page.getByText('Sources', { exact: true }).locator('xpath=following::button[1]')
if (await toggle.count()) await toggle.first().click()
await page.waitForTimeout(400)
const card = await page.locator('.layer-card').filter({ hasText: 'Canals & Aqueducts' }).first().innerText()
report.ok('the card says the risk is the illustrative river model', /illustrative river model/.test(card), card.replace(/\s+/g, ' '))
await browser.close()
process.exit(report.finish() ? 0 : 1)
