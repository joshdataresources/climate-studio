import { launchBrowser, createReporter, BASE_URL } from './lib/browser.mjs'

/**
 * The metro card's figures exist only for SSP5-8.5, and the dashboard's "RCP 2.6"
 * is SSP2-4.5 scaled by a warming ratio. Neither may pass itself off as the
 * selected scenario.
 */
const report = createReporter('No silent scenario substitution')
const browser = await launchBrowser()

const phoenixCard = async scenario => {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } })
  await page.goto(`${BASE_URL}/?lat=33.45&lng=-112.07&z=7&layers=metro_weather&scenario=${scenario}&year=2055`,
    { waitUntil: 'domcontentloaded' })
  await page.locator('.layer-card').first().waitFor({ timeout: 30000 })
  const card = page.locator('[role="button"]').filter({ hasText: /^\d+Phoenix/ }).first().locator('xpath=..')
  await card.waitFor({ timeout: 20000 }).catch(() => {})
  const text = (await card.count()) ? await card.innerText() : ''
  await page.close()
  return text
}

const low = await phoenixCard('rcp26')
report.ok('Phoenix card renders under RCP 2.6', /Phoenix/.test(low), low.slice(0, 80))
report.ok('the card names the scenario its figures use', /SSP5-8\.5/.test(low))
report.ok('under RCP 2.6 the card says the scenario is not available', /Not available for this scenario/.test(low))

const high = await phoenixCard('rcp85')
report.ok('under RCP 8.5 the card shows no not-available note', /Phoenix/.test(high) && !/Not available for this scenario/.test(high))

// Dashboard: choose the low scenario through its own selector.
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } })
await page.goto(`${BASE_URL}/dashboard`, { waitUntil: 'domcontentloaded' })
await page.locator('button[role="combobox"]').first().waitFor({ timeout: 30000 })
const options = []
await page.locator('button[role="combobox"]').first().click()
for (const o of await page.getByRole('option').all()) options.push(await o.innerText())
report.ok('the low option is labelled a scaled estimate', options.some(o => /SSP1-2\.6.*scaled estimate/.test(o)), options.join(' | '))
report.ok('no option is labelled plain "RCP 2.6 (Low)"', !options.includes('RCP 2.6 (Low)'))
await page.getByRole('option', { name: /SSP1-2\.6/ }).click()
await page.waitForTimeout(1500)
const note = page.locator('[data-testid="low-scenario-note"]').first()
const noteText = (await note.count()) ? await note.innerText() : ''
report.ok('the dashboard says how the low scenario was derived', /Scaled from SSP2-4\.5/.test(noteText) && /IPCC AR6/.test(noteText), noteText)
await page.close()

await browser.close()
process.exit(report.finish() ? 0 : 1)
