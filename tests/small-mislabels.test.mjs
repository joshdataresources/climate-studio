import { launchBrowser, createReporter, BASE_URL } from './lib/browser.mjs'
import { readFileSync } from 'node:fs'

/** Five small labels that did not match their data. */
const report = createReporter('Small mislabels corrected')
const browser = await launchBrowser()
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } })
await page.goto(`${BASE_URL}/?layers=topographic_relief,metro_weather,factories`, { waitUntil: 'domcontentloaded' })
await page.locator('.layer-card').first().waitFor({ timeout: 30000 })
const toggle = page.getByText('Sources', { exact: true }).locator('xpath=following::button[1]')
if (await toggle.count()) await toggle.first().click()
await page.waitForTimeout(800)
const body = await page.evaluate(() => document.body.innerText)

report.ok('topographic relief names SRTM, not the National Elevation Dataset', /SRTM/.test(body) && !/National Elevation Dataset/.test(body))
report.ok('Metro Weather is not labelled "NOAA / NASA"', !/NOAA \/ NASA/.test(body))
report.ok('Metro Weather names CMIP6 SSP5-8.5', /NEX-GDDP-CMIP6 \(SSP5-8\.5\), FEMA NRI/.test(body))
report.ok('no factory "Climate Risk" filter for a score that no longer exists', !/Low \(0-3\)|Medium \(4-6\)|High \(7-10\)/.test(body))

const card = readFileSync(new URL('../apps/climate-studio/src/components/MetroMapCard.tsx', import.meta.url), 'utf8')
report.ok('metro card says "vs 1995–2014", not "vs 1995"', /vs 1995–2014\)/.test(card) && !/vs 1995\)/.test(card))

await page.goto(`${BASE_URL}/design-system`, { waitUntil: 'domcontentloaded' })
await page.getByText('Global Anomaly Projection').first().waitFor({ timeout: 30000 })
const ds = await page.evaluate(() => document.body.innerText)
report.ok('design-system anomaly tile shows the IPCC SSP5-8.5 figure (+4.4°C), not +4.8', /\+4\.4°C/.test(ds) && !/\+4\.8°C/.test(ds))
await browser.close()
process.exit(report.finish() ? 0 : 1)
