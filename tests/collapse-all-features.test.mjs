import { launchBrowser, createReporter, BASE_URL } from './lib/browser.mjs'

/**
 * "Collapse All Features" used a hand-typed list that missed Wildfire Hazard, Sea Level Rise
 * and FEMA Flood Zones, so those sections stayed open. The tablet list had other gaps.
 * Every section on show must close, and open again.
 */
const report = createReporter('Collapse All Features closes every section')
const browser = await launchBrowser()

for (const [name, width] of [['desktop', 1440], ['tablet', 900]]) {
  const page = await browser.newPage({ viewport: { width, height: 1000 } })
  await page.goto(BASE_URL, { waitUntil: 'domcontentloaded' })
  const layers = page.locator('.layer-card')
  await layers.first().waitFor({ timeout: 30000 })
  // Turn every layer on, one click each, so every section is on show.
  for (let i = 0; i < await layers.count(); i++) {
    if (!/\bactive\b/.test(await layers.nth(i).getAttribute('class'))) await layers.nth(i).click({ position: { x: 60, y: 12 } })
  }
  if (name === 'tablet') await page.getByRole('button', { name: 'Features', exact: true }).click()
  const button = page.getByRole('button', { name: 'Collapse All Features' })
  await button.waitFor({ timeout: 15000 })
  // An open section has content after its title row.
  const sections = () => page.evaluate(() => [...document.querySelectorAll('.feature-card')]
    .filter(c => c.offsetParent && c.querySelector('.cursor-pointer h4'))
    .map(c => ({ title: c.querySelector('h4').textContent.trim(), open: c.children.length > 1 })))
  const before = await sections()
  report.ok(`${name}: sections start open`, before.length >= 8 && before.every(s => s.open), JSON.stringify(before))
  await button.click()
  const open = (await sections()).filter(s => s.open).map(s => s.title)
  report.ok(`${name}: all ${before.length} sections close`, open.length === 0, `still open: ${open.join(', ')}`)
  await page.getByRole('button', { name: 'Expand All Features' }).click()
  report.ok(`${name}: all sections open again`, (await sections()).every(s => s.open))
  await page.close()
}

await browser.close()
process.exit(report.finish() ? 0 : 1)
