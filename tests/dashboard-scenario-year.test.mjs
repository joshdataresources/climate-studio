import { launchBrowser, createReporter, BASE_URL } from './lib/browser.mjs'

/**
 * The dashboard's scenario selector said RCP 4.5 while the resilience leaderboard,
 * trajectory and report were fixed to SSP5-8.5, and the report showed "2025" when the
 * page was set to 2030 (2030 sits in the 2025-2034 decade the scores use). The
 * leaderboard, trajectory and report must follow the page's scenario and name the
 * decade; SSP1-2.6, which has no index, must say it is shown under SSP2-4.5.
 */
const report = createReporter('Dashboard leaderboard, trajectory and report follow the page scenario and year')
const browser = await launchBrowser()
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } })

// Set scenario and year on the map, then move to the dashboard in-app (state carries over).
await page.goto(`${BASE_URL}/?year=2065&scenario=rcp45`, { waitUntil: 'domcontentloaded' })
await page.locator('.layer-card').first().waitFor({ timeout: 30000 })
await page.locator('a[href="/dashboard"]').first().click()
const title = page.locator('[data-testid="leaderboard-title"]')
await title.waitFor({ timeout: 30000 })

const t245 = (await title.innerText()).replace(/\s+/g, ' ')
report.ok(`leaderboard names the decade and scenario (${t245})`, /2065–2074 · SSP2-4\.5/.test(t245))
const source = await page.evaluate(() => document.body.innerText.match(/Source: Climate Studio[^\n]*/)?.[0] || '')
report.ok('trajectory source names SSP2-4.5', /SSP2-4\.5/.test(source) && !/\(SSP5-8\.5\)/.test(source), source)

// Leaderboard scores are the SSP2-4.5 index, and differ from SSP5-8.5.
const expected = await page.evaluate(async () => {
  const r = await import('/src/utils/resilienceScore.ts')
  const a = r.rankMetros(2065, r.DEFAULT_WEIGHTS, 'ssp245')[0]
  const b = r.rankMetros(2065, r.DEFAULT_WEIGHTS, 'ssp585').find(m => m.metroKey === a.metroKey)
  return { name: a.name, s245: Math.round(a.composite), s585: Math.round(b.composite) }
})
const board = await title.locator('xpath=..').innerText()
const firstRow = board.split('\n').map(s => s.trim()).filter(Boolean)
const nameAt = firstRow.indexOf(expected.name)
report.ok(`top metro is ${expected.name} with its SSP2-4.5 score ${expected.s245}`,
  nameAt >= 0 && Number(firstRow[nameAt + 1]) === expected.s245, firstRow.slice(0, 6).join(' | '))
report.ok(`SSP2-4.5 and SSP5-8.5 scores differ in 2065 (${expected.s245} vs ${expected.s585})`, expected.s245 !== expected.s585)

// The report opens on the page's scenario and decade.
await page.locator('button[aria-label^="Generate report for"]').first().click()
const dialog = page.locator('[role="dialog"]')
await dialog.waitFor({ timeout: 15000 })
await page.waitForTimeout(800)
const rep = await page.evaluate(() => {
  const d = document.querySelector('[role="dialog"]')
  const f = d?.querySelector('iframe')
  return { text: f?.contentDocument?.body?.innerText || d?.innerText || '', select: d?.querySelector('select')?.value }
})
report.ok('report opens on SSP2-4.5', rep.select === 'ssp245', String(rep.select))
report.ok('report names the 2065–2074 decade', /Projection decade 2065–2074/.test(rep.text), rep.text.slice(0, 160))
// Half the heat score is dry-bulb days over 95°F; the report used to say only "wet-bulb".
report.ok('report says heat counts hot days as well as humid heat', /half humid heat .* half hot days \(daily high above 95°F/.test(rep.text))
await page.locator('button[aria-label="Close report"]').click()

// SSP1-2.6 has no index: say so, and show SSP2-4.5.
await page.locator('button[role="combobox"]').filter({ hasText: /SSP2-4\.5/ }).first().click()
await page.getByRole('option', { name: /SSP1-2\.6/ }).click()
await page.locator('[data-testid="leaderboard-scenario-note"]').waitFor({ timeout: 10000 }).catch(() => {})
const t126 = (await title.innerText()).replace(/\s+/g, ' ')
const note = await page.locator('[data-testid="leaderboard-scenario-note"]').count()
report.ok(`under SSP1-2.6 the leaderboard says it shows SSP2-4.5 (${t126})`, note === 1 && /SSP2-4\.5/.test(t126))

await browser.close()
process.exit(report.finish() ? 0 : 1)
