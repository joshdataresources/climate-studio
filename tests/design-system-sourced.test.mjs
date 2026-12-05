import { launchBrowser, createReporter, BASE_URL } from './lib/browser.mjs'

/**
 * The design-system page's "Global Controls" demo used its own invented formulas:
 * sea level ramping 1→10 ft, an 800 mm precipitation baseline, a drought index from
 * 1.0, soil moisture from 60%. It must now show exactly what the Studio's Climate
 * Projections widget shows for the same scenario and year.
 */
const report = createReporter('Design-system demo matches the sourced projections')
const browser = await launchBrowser()

const metric = (text, label) => {
  const m = text.match(new RegExp(label + '\\s*\\n?\\s*([+\\-~]?[\\d.]+)'))
  return m ? Number(m[1].replace(/[~+]/g, '')) : NaN
}

const SCENARIO_LABEL = { rcp45: 'RCP 4.5 (Moderate)', rcp85: 'RCP 8.5 (High)' }

for (const scenario of ['rcp45', 'rcp85']) {
  // The Studio widget, driven by URL state.
  const studio = await browser.newPage({ viewport: { width: 1600, height: 1000 } })
  await studio.goto(`${BASE_URL}/?year=2100&scenario=${scenario}`, { waitUntil: 'domcontentloaded' })
  await studio.locator('.layer-card').first().waitFor({ timeout: 30000 })
  await studio.waitForTimeout(1500)
  const studioText = await studio.evaluate(() => document.body.innerText)
  await studio.close()

  // The demo, driven through its own controls.
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } })
  await page.goto(`${BASE_URL}/design-system`, { waitUntil: 'domcontentloaded' })
  const demo = page.locator('[data-testid="global-controls-demo"]')
  await demo.waitFor({ timeout: 30000 })
  await demo.scrollIntoViewIfNeeded()
  if (scenario !== 'rcp45') {
    await demo.locator('button[role="combobox"]').first().click()
    await page.getByRole('option', { name: SCENARIO_LABEL[scenario] }).click()
  }
  await demo.locator('[role="slider"]').first().focus()
  await page.keyboard.press('End')
  await page.waitForTimeout(300)
  const demoText = await demo.innerText()

  for (const label of ['Sea Level Rise', 'Temp. Anomaly', 'Actual Temp.']) {
    const a = metric(demoText, label.replace('.', '\\.'))
    const b = metric(studioText, label.replace('.', '\\.'))
    report.ok(`${scenario} 2100 ${label}: demo ${a}, studio ${b}`, Number.isFinite(a) && Math.abs(a - b) < 0.05)
  }
  report.ok(`${scenario}: demo shows no precipitation, drought or soil figure`,
    !/Precipitation|Drought|Soil Moisture/.test(demoText), demoText.replace(/\s+/g, ' ').slice(0, 200))
  if (scenario === 'rcp45') {
    const body = await page.evaluate(() => document.body.innerText)
    report.ok('page offers no Soil Moisture metric', !/Soil Moisture/.test(body))
    report.ok('demo cites its sources', /NOAA Technical Report/.test(demoText) && /IPCC AR6/.test(demoText))
  }
  await page.close()
}

await browser.close()
process.exit(report.finish() ? 0 : 1)
